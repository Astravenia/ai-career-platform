import {chooseVersion} from '../public/versions.mjs'
import {personalize,ordered} from '../public/student.mjs'
import {saveLeverHistory} from './lever-date.mjs'
import {DAY,MAX_DAYS,AUTO_DAYS,byFreshness,eligible,visible,sameOpening,signature,identity,sourceDate} from '../public/freshness.mjs'
import {boardJobs,sources,rank} from '../public/match.mjs'

import {smallBoard,provider} from '../public/catalog.mjs'
import {jobFamilies} from '../public/discovery.mjs'

export function enrich(board,items,now){
 const byId=new Map(items.map(j=>[board+':'+j.id,j]))
 return boardJobs(board,items).map(j=>{
  const doc=byId.get(j.id),published=sourceDate(doc.first_published,now)
  return {...j,...identity(doc),fingerprint:signature(j.title,j.location),published,edited:sourceDate(doc.updated_at,now),dated:+!!published}
 })
}
export async function storeBoard(db,board,items,now=Date.now(),total=null){
 if(!Object.hasOwn(sources,board)||!Array.isArray(items))throw Error('Invalid board response')
 const rows=enrich(board,items,now)
 const batch=[]
 // Group writes to stay inside D1's bind-parameter limit. Only a valid snapshot may retire listings.
 for(let i=0;i<rows.length;i+=10){
  const chunk=rows.slice(i,i+10)
  batch.push(db.prepare('INSERT INTO posting_meta(id,company,opening,req,fingerprint,published,edited,first_seen,last_seen,dated) VALUES '+chunk.map(()=>'(?,?,?,?,?,?,?,?,?,?)').join(',')+
   ' ON CONFLICT(id) DO UPDATE SET opening=coalesce(posting_meta.opening,excluded.opening), req=coalesce(posting_meta.req,excluded.req), fingerprint=CASE WHEN length(posting_meta.fingerprint)=0 THEN excluded.fingerprint ELSE posting_meta.fingerprint END, published=coalesce(min(posting_meta.published,excluded.published),posting_meta.published,excluded.published), edited=excluded.edited,dated=excluded.dated,last_seen=excluded.last_seen WHERE excluded.last_seen>=posting_meta.last_seen')
   .bind(...chunk.flatMap(j=>[j.id,j.company,j.opening,j.req,j.fingerprint,j.published,j.edited,now,now,j.dated])))
  batch.push(db.prepare('INSERT INTO jobs(id,company,title,location,url,seen) SELECT * FROM (VALUES '+chunk.map(()=>'(?,?,?,?,?,?)').join(',')+') WHERE ? >= coalesce((SELECT v FROM meta WHERE k=?),0)'+
   ' ON CONFLICT(id) DO UPDATE SET title=excluded.title,location=excluded.location,url=excluded.url,seen=excluded.seen WHERE excluded.seen>=jobs.seen')
   .bind(...chunk.flatMap(j=>[j.id,j.company,j.title,j.location,j.url,now]),now,board))
 }
 // A new link for an existing opening cannot reset its original age.
 if(rows.length)for(const col of ['opening','req']){
  batch.push(db.prepare(`UPDATE posting_meta AS m SET published=(SELECT min(z.published) FROM posting_meta z WHERE z.company=m.company AND z.${col}=m.${col}) WHERE m.company=? AND m.last_seen=? AND m.${col} IS NOT NULL AND m.published IS NOT NULL AND EXISTS(SELECT 1 FROM posting_meta z WHERE z.company=m.company AND z.${col}=m.${col} AND z.published<m.published)`).bind(sources[board],now))
 }
 // Tied clocks are possible. Retire missing IDs without deleting rows from newer snapshots.
 if(!items.partial)batch.push(db.prepare('DELETE FROM jobs WHERE company=? AND (seen<? OR (seen=? AND id NOT IN (SELECT value FROM json_each(?))))').bind(sources[board],now,now,JSON.stringify(rows.map(j=>j.id))))
 batch.push(db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=max(meta.v,excluded.v)').bind(board,now))
 if(items.partial)batch.push(db.prepare("DELETE FROM jobs WHERE company=? AND seen<?").bind(sources[board],now-DAY))
 // Only retire the exact public listing. Keep posting_meta and per-user
 // history so reopening cannot reset age, skips or application deduplication.
 if(items.partial&&items.workdayClosures&&provider(board)==='workday'){
  for(const j of items.workdayClosures){
   batch.push(db.prepare('DELETE FROM jobs WHERE id=? AND company=? AND title=? AND url=? AND seen<=? AND (SELECT v FROM meta WHERE k=?)=?')
    .bind(board+':'+j.id,sources[board],j.title,j.publicUrl,now,board,now))
  }
 }
 if(Number.isSafeInteger(total)){
  batch.push(db.prepare('INSERT INTO meta(k,v) SELECT ?,? WHERE (SELECT v FROM meta WHERE k=?)=? ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v<>excluded.v').bind('size:'+board,total,board,now))
 }
 const history=saveLeverHistory(db,board,items,now)
 if(history)batch.push(history)
 await db.batch(batch)
 return rows.length
}
// Only advance past a fully exhausted search. A permit change, interrupted run,
// new UTC day or periodic sweep always inspects the entire available inventory.
export function scanFloor(a,mode,now){
 const full=now-DAY,prior=a.last_run
 if(mode!=='strict'||!prior||now<=prior||Math.floor(now/7200000)!==Math.floor(prior/7200000)||!a.run_state?.includes('No new matches'))return full
 return Math.max(full,prior-180000)
}
export async function recommendations(db,a,skills,now=Date.now(),mode="strict",files=[]){
 const query=(s,...args)=>db.prepare(s).bind(...args).all().then(r=>r.results)
 const floor=scanFloor(a,mode,now)
 const [jobs,existing,views]=await Promise.all([
  query('SELECT j.*,m.opening,m.req,m.fingerprint,m.published,m.dated,m.edited,m.first_seen,e.evidence,e.risk,s.tags AS skillTags FROM jobs j JOIN posting_meta m ON m.id=j.id LEFT JOIN analyst_evidence e ON e.job=j.id AND e.title=j.title AND e.retry>? LEFT JOIN job_skills s ON s.job=e.job AND s.checked=e.checked WHERE j.seen>? AND coalesce(m.published,m.first_seen)>? AND (j.seen>? OR e.checked>?)',now,now-DAY,now-MAX_DAYS*DAY,floor,floor),
  query("SELECT a.job AS id,a.company,a.title,a.location,a.created,m.opening,m.req,m.fingerprint FROM applications a LEFT JOIN posting_meta m ON a.job=m.id WHERE a.uid=? AND a.channel!='sandbox'",a.id),
  query('SELECT v.shown,v.skipped,m.id,m.company,m.opening,m.req,m.fingerprint FROM recommendation_views v JOIN posting_meta m ON m.id=v.job WHERE v.uid=?',a.id)
 ])
 for(const row of existing)row.fingerprint=signature(row.title,row.location)
 const historyMatch=(j,b)=>sameOpening(j,b)||(j.company===b.company&&j.fingerprint&&j.fingerprint===b.fingerprint)
 const boardSizes=new Map()
 const prefs=JSON.parse(a.prefs)||{roles:[]}
 const group=rows=>{
  const groups=new Map()
  for(const row of rows){
   if(!groups.has(row.company))groups.set(row.company,[])
   groups.get(row.company).push(row)
  }
  return groups
 }
 const applications=group(existing),history=group(views),selected=new Map()
 const ranked=[]
 for(const j of jobs){
  if(!visible(j,now)||prefs.filters?.excluded?.includes(j.company))continue
  const matched=a.current_pdf&&rank(j,prefs,skills,mode!=='strict')
  if(matched) ranked.push(mode==='strict'?matched:files.length?chooseVersion(matched,files,a.current_pdf):personalize(matched,skills))
  else if(mode==='all')ranked.push(chooseVersion({...j,explore:true,priority:false,score:0,reason:jobFamilies(j.title).join(' / ')||'Other role'},files,a.current_pdf))
 }
 if(mode!=='strict'&&ranked.length){
  const keys=[...new Set(ranked.map(j=>'size:'+j.id.split(':')[0]))]
  for(let i=0;i<keys.length;i+=600){
   const sizes=await query('SELECT k,v FROM meta WHERE k IN (SELECT value FROM json_each(?))',JSON.stringify(keys.slice(i,i+600)))
   for(const row of sizes)boardSizes.set(row.k.slice(5),row.v)
  }
 }
 ranked.sort((a,b)=>Number(!!a.explore)-Number(!!b.explore)||byFreshness(a,b,now))
 const keep=[]
 for(const j of ranked){
  if((applications.get(j.company)||[]).some(b=>historyMatch(j,b)))continue
  const siblings=selected.get(j.company)||[]
  if(siblings.some(b=>sameOpening(j,b)))continue
  const past=(history.get(j.company)||[]).filter(b=>historyMatch(j,b))
  if(past.some(b=>b.skipped))continue
  siblings.push(j)
  selected.set(j.company,siblings)
  const board=j.id.split(':')[0]
  const focus=boardSizes.has(board)?boardSizes.get(board)>0&&boardSizes.get(board)<=50:smallBoard(board)
  // First seen limits unverified openings. Never label it as publication.
  const fallback=!!(prefs.filters?.allowUndated===true&&j.inTrack&&!j.related&&!j.explore&&!j.caution&&
   j.published==null&&!j.dated&&j.first_seen>now-AUTO_DAYS*DAY&&j.first_seen<=now&&
   (j.edited==null||j.edited>now-AUTO_DAYS*DAY&&j.edited<=now))
  keep.push({...j,focus,fallback,shown:past.length?Math.min(...past.map(v=>v.shown)):null,timely:!j.related&&!j.explore&&!j.caution&&eligible(j,now)})
 }
 return mode==='strict'?keep:ordered(keep,now)
}
// SQL equivalents for transactional checks. Pin consumed identities across user sessions and resume versions.
// Same employer and title is deliberately conservative, even across different cities or ATS IDs.
const sameRole=(a,b)=>`(instr(${a}.fingerprint,'|')>1 AND substr(${a}.fingerprint,1,instr(${a}.fingerprint,'|'))=substr(${b}.fingerprint,1,instr(${b}.fingerprint,'|')))`
export const duplicateSQL=`(x.job=y.id OR (x.company=y.company AND (
 (m.opening IS NOT NULL AND m.opening=y.opening) OR (m.req IS NOT NULL AND m.req=y.req)
 OR ${sameRole('m','y')} OR lower(trim(x.title))=lower(trim(b.title)) OR (m.fingerprint=y.fingerprint AND y.fingerprint<>'')
)))`
export const notSkipped=(owner='accounts.id')=>`NOT EXISTS(SELECT 1 FROM recommendation_views v JOIN posting_meta h ON h.id=v.job WHERE v.uid=${owner} AND v.skipped=1 AND h.company=y.company AND (h.id=y.id OR h.opening=y.opening OR h.req=y.req OR ${sameRole('h','y')} OR (h.fingerprint=y.fingerprint AND h.fingerprint<>'')))`
export const recordGuard=` AND EXISTS(SELECT 1 FROM posting_meta y JOIN jobs b ON b.id=y.id WHERE y.id=? AND b.seen>? AND coalesce(y.published,y.first_seen)>? AND ${notSkipped()} AND NOT EXISTS(SELECT 1 FROM applications x LEFT JOIN posting_meta m ON m.id=x.job WHERE x.uid=accounts.id AND ${duplicateSQL}))`
// Check age, availability, and prior attempts again while holding the final D1 write lock.
// Recheck grant flags and age in the same write as the final send claim.
const scheduledAge=`((y.dated=1 AND y.published>? AND y.published<=?) OR
 (y.dated=0 AND y.published IS NULL AND y.first_seen>? AND y.first_seen<=?
  AND (y.edited IS NULL OR (y.edited>? AND y.edited<=?))
  AND EXISTS(SELECT 1 FROM accounts g WHERE g.id=j.uid AND json_type(g.prefs,'$.filters.dataTrack')='true'
   AND json_type(g.prefs,'$.filters.allowUndated')='true' AND json_extract(g.prefs,'$.level')='graduate')))`
export function liveGate(auto){
 return `EXISTS(SELECT 1 FROM posting_meta y JOIN jobs b ON b.id=y.id WHERE y.id=j.job AND b.seen>? AND b.company=j.company AND b.title=j.title AND b.location=j.location AND ${notSkipped('j.uid')} AND ${auto?scheduledAge:'coalesce(y.published,y.first_seen)>?'} AND NOT EXISTS(
 SELECT 1 FROM applications x LEFT JOIN posting_meta m ON m.id=x.job LEFT JOIN dispatches z ON z.app=x.id
 WHERE x.uid=j.uid AND x.id<>j.id AND ${duplicateSQL}
 AND (x.status<>'review' OR z.stage IN ('sending','submitted','uncertain') OR x.created<j.created OR (x.created=j.created AND x.id<j.id))))`
}
export const liveArgs=(auto,t)=>[t-DAY,t-(auto?AUTO_DAYS:MAX_DAYS)*DAY,...(auto?[t,t-AUTO_DAYS*DAY,t,t-AUTO_DAYS*DAY,t]:[])]

