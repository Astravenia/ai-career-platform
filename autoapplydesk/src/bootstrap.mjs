import {signature} from '../public/freshness.mjs'
import {sources,validJobKey} from '../public/catalog.mjs'
import {snapshot} from './initial-feed.mjs'

// Initial public results for new boards only. Never reopen a job after a newer sync.
export async function initializeBoards(db,by,now=Date.now(),boards=snapshot){
 if(by['initial-015'])return
 const insertJobs=db.prepare("INSERT OR IGNORE INTO jobs(id,company,title,location,url,seen) SELECT value->>0,value->>1,value->>2,value->>3,value->>4,value->>5 FROM json_each(?) WHERE NOT EXISTS(SELECT 1 FROM meta WHERE k=(value->>6))")
 const insertMeta=db.prepare("INSERT OR IGNORE INTO posting_meta(id,company,opening,req,fingerprint,published,edited,first_seen,last_seen,dated) SELECT value->>0,value->>1,value->>7,value->>8,value->>9,value->>10,value->>11,value->>5,value->>5,(value->>10) IS NOT NULL FROM json_each(?) WHERE NOT EXISTS(SELECT 1 FROM meta WHERE k=(value->>6))")
 const batch=[]
 let rows=[]
 const synced={}
 const flush=()=>{
  const chunk=JSON.stringify(rows)
  batch.push(insertMeta.bind(chunk),insertJobs.bind(chunk))
  rows=[]
 }
 for(const [board,stamp,items] of boards){
  if(by[board]||!Object.hasOwn(sources,board)||stamp>now||now-stamp>3*3600000)continue
  for(const [id,title,location,url,opening,req,published,edited] of items){
   if(!validJobKey(id)||!id.startsWith(board+':')||!url.startsWith('https://'))continue
   rows.push([id,sources[board],title,location,url,stamp,board,opening,req,signature(title,location),published,edited])
   if(rows.length>=100)flush()
  }
  synced[board]=stamp
 }
 if(rows.length)flush()
 // Mark the imported boards together with their data, in a single D1 transaction.
 batch.push(db.prepare('INSERT OR IGNORE INTO meta(k,v) SELECT key,value FROM json_each(?)').bind(JSON.stringify({...synced,'initial-015':now})))
 await db.batch(batch)
 Object.assign(by,synced)
}
