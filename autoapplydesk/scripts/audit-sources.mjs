// Read-only public source audit. No applicant, D1, browser or permit bindings.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {provider,sources,upstreamSlug} from '../public/catalog.mjs'
import {DAY,eligible,visible,sameOpening} from '../public/freshness.mjs'
import {fetchBoard} from '../src/feeds.mjs'
import {storeBoard} from '../src/postings.mjs'

export async function audit(keys,request=fetch,now=Date.now()){
 if(!keys.length||keys.length>100)throw Error('Provide 1 to 100 catalog keys')
 const employers=new Set(),feeds=new Set()
 for(const key of keys){
  const kind=provider(key),slug=upstreamSlug(key)
  if(!['ashby','lever','greenhouse'].includes(kind)||!/^[a-z0-9_-]+$/i.test(slug))throw Error('Unsupported feed')
  const employer=sources[key].normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const id=kind+':'+slug.toLowerCase()
  if(employers.has(employer)||feeds.has(id))throw Error('Duplicate employer or feed')
  employers.add(employer);feeds.add(id)
 }
 const d=new DatabaseSync(':memory:')
 try{
  d.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
  const db={
   prepare:q=>({bind:(...args)=>({run:()=>d.prepare(q).run(...args)})}),
   batch:rows=>{
    d.exec('BEGIN')
    try{for(const row of rows)row.run();d.exec('COMMIT')}
    catch(e){d.exec('ROLLBACK');throw e}
   }
  }
  const out=[]
  for(const key of keys){
   const kind=provider(key)
   try{
    const items=await fetchBoard(key,request,[],now)
    await storeBoard(db,key,items,now,items.total)
    const mapped=d.prepare('SELECT j.*,m.* FROM jobs j JOIN posting_meta m ON j.id=m.id WHERE j.company=? ORDER BY j.id').all(sources[key])
    const active=mapped.filter(j=>visible(j,now))
    const dated=active.filter(j=>j.dated&&j.published>0&&j.published<=now)
    const week=dated.filter(j=>eligible(j,now))
    const unique=week.filter((j,i)=>!week.slice(0,i).some(other=>sameOpening(j,other)))
    out.push({key,kind,status:dated.length?'dated':'no_dated_match',volume:items.total,
     mapped:mapped.length,visible:active.length,dated:dated.length,week:week.length,
     uniqueWeek:unique.length,day:week.filter(j=>j.published>now-DAY).length})
   }catch{
    // Failed reads must not look like successful, empty boards.
    out.push({key,kind,status:'error'})
   }
  }
  return {asOf:new Date(now).toISOString(),boards:out}
 }finally{d.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const report=await audit(process.argv.slice(2))
 console.log(JSON.stringify(report,null,2))
 if(report.boards.some(b=>b.status==='error'))process.exitCode=1
}
