import {activeFiles,companyMix} from '../public/versions.mjs'
export const resumeFiles=(db,id)=>all(db,'SELECT p.id,p.sha,p.filename,p.created,p.skills,r.track FROM pdfs p LEFT JOIN resume_tracks r ON r.pdf=p.id WHERE p.uid=? AND length(p.body)>0 ORDER BY p.created DESC',id)
import {leverHistory} from './lever-date.mjs'
import {initializeBoards} from './bootstrap.mjs'
import {compatibleCompanies,smallBoard,boardInfo} from '../public/catalog.mjs'
import {liveGate,liveArgs} from './postings.mjs'
import {fetchBoard} from './feeds.mjs'
import {provider} from '../public/catalog.mjs'
import {storeBoard,recommendations,recordGuard} from './postings.mjs'
import {DAY,MAX_DAYS,eligible} from '../public/freshness.mjs'
import {sources} from '../public/match.mjs';
export const newMatch='Matched your search. Check the form and required answers.';
export const uuid=()=>crypto.randomUUID();
export async function hash(x){
 const buf=await crypto.subtle.digest('SHA-256',typeof x==='string'?new TextEncoder().encode(x):x);
 return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
}
export const all=async (db,q,...v)=>(await db.prepare(q).bind(...v).all()).results;
export const one=(db,q,...v)=>db.prepare(q).bind(...v).first();
export const exec=(db,q,...v)=>db.prepare(q).bind(...v).run();
// Retry-After can be a delay in seconds or a GMT date. Use at least
// the normal one-hour board interval. Never store a raw upstream header.
function retryUntil(header,now){
 let delay
 if(/^\d+$/.test(header))delay=now+Number(header)*1000
 else if(header?.endsWith(' GMT')){
  const parsed=Date.parse(header)
  if(Number.isFinite(parsed)&&new Date(parsed).toUTCString()===header)delay=parsed
 }
 return Math.max(now+3600000,Number.isSafeInteger(delay)?delay:0)
}
export async function refresh(db,board,request=fetch,stamp){
 const t=stamp??Date.now(),kind=provider(board)
 const history=kind==='lever'?await leverHistory(db,board,t):[]
 let items
 if(kind==='workday'){
  const key='wd-limit:'+board
  if(await one(db,'SELECT 1 FROM meta WHERE k=? AND v>?',key,t))throw Error('Workday cooldown')
  let until=0
  const read=async(url,options)=>{
   const res=await request(url,options)
   if(res.status===429)until=retryUntil(res.headers?.get?.('Retry-After'),stamp??Date.now())
   return res
  }
  try{items=await fetchBoard(board,read,history,t)}
  finally{
   // Even a failed first query must protect the next scheduled scan.
   if(until)await exec(db,'INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=max(v,excluded.v)',key,until)
  }
 }else items=await fetchBoard(board,request,history,t)
 return storeBoard(db,board,items,t,items.total)
}
export async function matches(db,a,mode="strict",available){
 if(!a.prefs||!a.current_pdf){
  return mode==='all'?recommendations(db,a,[],Date.now(),mode):[]
 }
 if(mode!=='strict'){
  const files=activeFiles(available||await resumeFiles(db,a.id),a.current_pdf)
  return recommendations(db,a,files.find(f=>f.id===a.current_pdf)?.found||[],Date.now(),mode,files)
 }
 const pdf=await one(db,'SELECT skills FROM pdfs WHERE id=? AND uid=?',a.current_pdf,a.id);
 if(!pdf)return [];
 return recommendations(db,a,JSON.parse(pdf.skills),Date.now(),mode)
}
const rowSQL='INSERT OR IGNORE INTO applications(id,uid,job,pdf,company,title,location,url,score,status,channel,detail,receipt,created,updated) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM accounts WHERE id=? AND revision=? AND current_pdf=?';
export function record(db,a,j,kind,channel,detail,receipt=null,id=uuid(),guard=false){
 const t=Date.now();
 const real=channel!=='sandbox'
 const chosen=real&&kind==='review'&&j.pdf?j.pdf:a.current_pdf
 const verify=chosen!==a.current_pdf
 return db.prepare(rowSQL+(verify?' AND EXISTS(SELECT 1 FROM pdfs p WHERE p.id=? AND p.uid=accounts.id AND length(p.body)>0)':'')+(real?recordGuard:'')+(guard?' AND enabled=1':'')).bind(id,a.id,j.id,chosen,j.company,j.title,j.location,j.url,j.score,kind,channel,detail,receipt,t,t,a.id,a.revision,a.current_pdf,...(verify?[chosen]:[]),...(real?[j.id,t-DAY,t-MAX_DAYS*DAY]:[]))
}
// Isolated test receiver. Verify the exact payload before returning a receipt.
// It has no network access, and cannot report a real application.
async function receiveTest(db,a,p){
 const file=await one(db,'SELECT body,sha FROM pdfs WHERE uid=? AND id=?',a.id,a.current_pdf);
 if(!file||!p.work||!p.sponsor||!p.roles.length)throw Error('incomplete');
 const digest=await hash(new Uint8Array(file.body));
 if(digest!==file.sha)throw Error('attachment');
 const id=uuid(),receipt='TEST-'+uuid().slice(0,8).toUpperCase(),t=Date.now();
 const job={id:'test:'+a.revision,company:'AutoApplyDesk Lab',title:p.roles[0],location:p.city||'United States',url:'',score:0};
 const result=await db.batch([
 record(db,a,job,'test','sandbox','Internal test only. PDF and questionnaire validated. No employer contacted.',receipt,id,true),
 db.prepare('INSERT INTO test_receipts(app,sha,receipt,created) SELECT id,?,?,? FROM applications WHERE id=? AND uid=?').bind(digest,receipt,t,id,a.id)
 ]);
 return result[1].meta.changes
}
export async function processAccount(db,id,trigger){
 const now=Date.now(),lease=now+120000;
 const a=await db.prepare('UPDATE accounts SET lease_until=? WHERE id=? AND lease_until<? AND enabled=1 AND current_pdf IS NOT NULL AND prefs IS NOT NULL RETURNING *').bind(lease,id,now).first();
 if(!a)return;
 let summary='Run interrupted. No automatic retry of submissions.';
 try{
  const p=JSON.parse(a.prefs);
  const today=Math.floor(now/86400000)*86400000;
  const hit=await matches(db,a,p.searchOnly?'suggested':'strict');
  const fresh=await one(db,'SELECT EXISTS(SELECT 1 FROM jobs WHERE seen>? LIMIT 1) AS n',now-86400000);
  const permit=await one(db,'SELECT companies,limit_n,since FROM permits WHERE uid=? AND revision=? AND expires>?',id,a.revision,now)
  const since=Math.max(today,permit?.since||0)
  const count=await one(db,"SELECT count(*) AS n FROM applications WHERE uid=? AND channel!='sandbox' AND created>=?",id,since)
  const candidates=p.searchOnly?companyMix(hit.filter(j=>!j.caution&&(!j.related||j.evidence)&&eligible(j,now))):hit
  let jobs=candidates.slice(0,Math.max(0,p.daily-count.n))
  if(permit){
   const selected=new Set(JSON.parse(permit.companies))
   const taken=await one(db,"SELECT count(*) n FROM dispatches WHERE uid=? AND mode='schedule' AND stage IN ('sending','submitted','uncertain') AND stamp>=?",id,today)
   // Only actionable items reserve backlog slots. A rejected form releases its slot.
   const pending=await one(db,`SELECT count(*) n FROM applications j WHERE j.uid=? AND j.created>=? AND j.pdf=? AND j.company IN(SELECT value FROM json_each(?)) AND (j.status IN ('queued','filling') OR (j.status='review' AND j.detail=? AND NOT EXISTS (SELECT 1 FROM dispatches WHERE app=j.id))) AND ${liveGate(true)}`,id,Math.max(permit.since,now-DAY),a.current_pdf,permit.companies,newMatch,...liveArgs(true,now))
   const remaining=Math.max(0,permit.limit_n-taken.n-pending.n)
   const ready=hit.filter(j=>selected.has(j.company)&&j.timely&&compatible.has(j.company))
   const extra=hit.filter(j=>selected.has(j.company)&&j.fallback&&compatible.has(j.company))
   jobs=ready.slice(0,remaining)
   if(jobs.length<remaining)jobs.push(...extra.slice(0,remaining-jobs.length))
   // Keep untimely or unsupported recommendations in Jobs. Never create
   // review records merely to fill a shortfall in an automatic run.
  }
  let n=0;
  let supply=''
  if(permit){
   const approved=new Set(JSON.parse(permit.companies))
   const dated=hit.filter(j=>eligible(j,now))
   const inScope=dated.filter(j=>approved.has(j.company)&&compatible.has(j.company))
   const cautions=inScope.filter(j=>j.caution)
   supply=' · '+hit.length+' role matches · '+dated.length+' under 7 days · '+inScope.length+' in scope · '+cautions.length+' flagged by requirements · '+inScope.filter(j=>j.dutyMatch).length+' matched by duties'+(p.filters?.dataTrack?' · '+jobs.filter(j=>j.fallback).length+' undated selections':'')
  }
  if(jobs.length){
   const changes=await db.batch(jobs.map(j=>record(db,a,j,'review',provider(j.id.split(':')[0]),newMatch,null,uuid(),true)));
   n=changes.reduce((sum,r)=>sum+r.meta.changes,0)
  }
  const tested=p.test?await receiveTest(db,a,p):0;
  summary=n+(permit?' selected for automatic checks':' saved for later')+(tested?' · 1 test receipt':'')+(!fresh.n?' · Awaiting a fresh job feed':!hit.length?' · No new matches':'')+supply;
 }finally{
  await db.batch([db.prepare('UPDATE accounts SET lease_until=0,last_run=?,run_state=? WHERE id=? AND lease_until=?').bind(now,summary,id,lease),
   db.prepare('INSERT INTO runs(id,uid,at,trigger,summary) SELECT ?,?,?,?,? FROM accounts WHERE id=?').bind(uuid(),id,now,trigger,summary,id)]);
 }
 return summary;
}
// Interleave providers and sizes to avoid long bursts against any single host.
const fnv=k=>{let h=2166136261;for(const c of k)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
const catalog=Object.keys(sources).map(k=>[k,fnv(k)]).sort((a,b)=>a[1]-b[1]).map(r=>r[0])
const compatible=new Set(compatibleCompanies)
const fast=catalog.filter(k=>compatible.has(sources[k]))
const slice=(a,n,t)=>Array.from({length:n},(_,i)=>a[(t*n+i)%a.length])
export function rotation(minute){return [...new Set([...slice(catalog,15,minute),...slice(fast,Math.ceil(fast.length/250),minute)])]}
export const budgetRotation=minute=>slice(catalog,9,minute)
// Reserve two thirds for global discovery. The remaining six slots follow
// live, enabled grants, round-robin by account and then by company.
// This only changes public board reads. Dispatch rechecks the full permit.
const compatibleBoard=new Map(fast.map(board=>[sources[board],board]))
export function planBoards(minute,companies=[],turn=minute){
 const chosen=new Set(slice(catalog,12,minute))
 if(companies.length){
  for(const company of slice(companies,6,turn)){
   const board=compatibleBoard.get(company)
   if(board)chosen.add(board)
  }
 }
 const opposite=minute*12+Math.floor(catalog.length/2)
 for(let i=0;chosen.size<18;i++)chosen.add(catalog[(opposite+i)%catalog.length])
 return [...chosen]
}
// Sample three distances ahead so one completed half-sweep cannot exhaust the pool.
// This is only a hiring-volume proxy. Company headcount is unknown.
export function standbyBoards(minute,companies,planned){
 if(companies.length<=6)return []
 const allowed=new Set(companies)
 const extra=[]
 // Within each lookahead window, give the earlier opportunity to the
 // busier small board. Snapshot volume never proves a posting is fresh.
 for(const [start,end,ahead] of [[0,6,2],[6,10,4],[10,12,8]]){
  const window=[]
  const offset=minute*12+Math.floor(catalog.length/ahead)
  for(let i=start;i<end;i++){
   const k=catalog[(offset+i)%catalog.length]
   if(!planned.includes(k)&&smallBoard(k)&&compatible.has(sources[k])&&allowed.has(sources[k]))window.push(k)
  }
  extra.push(...window.sort((a,b)=>boardInfo(b)[3]-boardInfo(a)[3]))
 }
 return extra
}
async function scheduledPlan(db,minute,at){
 // Select just one list. Never load all users' JSON into a Worker.
 const active=' FROM permits p JOIN accounts a ON a.id=p.uid AND a.revision=p.revision AND a.current_pdf=p.pdf WHERE a.enabled=1 AND p.since<=? AND p.expires>?'
 const {n}=await one(db,'SELECT count(*) n'+active,at,at)
 if(!n)return {planned:planBoards(minute),standby:[]}
 const row=await one(db,'SELECT p.companies'+active+' ORDER BY p.uid LIMIT 1 OFFSET ?',at,at,minute%n)
 const companies=JSON.parse(row?.companies||'[]')
 const list=Array.isArray(companies)?companies:[]
 const planned=planBoards(minute,list,Math.floor(minute/n))
 return {planned,standby:standbyBoards(minute,list,planned)}
}
export async function scheduledBoards(db,minute,at){
 return (await scheduledPlan(db,minute,at)).planned
}
// Keep every broad slot. A recent public refresh in the six focused slots
// may yield to an older small board on the same grant. Never swap a failure
// for another site or use a missing timestamp as evidence of success.
export function refillBoards(planned,standby,stamps,at){
 const hour=3600000
 const values=new Map(stamps.map(({k,v})=>[k,v]))
 const last=k=>values.get(k)??0
 // Leave failed sites to the primary rotation for a day. Unseen sites
 // precede older successes. For ties keep the farthest lookahead first.
 const cold=standby.filter(k=>last(k)<=at-8*hour&&last('fail-'+k)<=at-DAY)
 cold.sort((a,b)=>Number(values.has(a))-Number(values.has(b)))
 const queue=[]
 for(const [i,k] of planned.entries()){
  if(last('wd-limit:'+k)>at)continue
  const seen=last(k)
  if(i>=12&&cold.length&&seen>at-6*hour&&seen<=at&&last('fail-'+k)<seen){
   queue.push(cold.shift())
  }else if(seen<=at-hour)queue.push(k)
 }
 return queue
}
export async function dueBoards(env,minute,at){
 const db=env.DB
 const {planned,standby}=env.HIGH_CAPACITY==='1'?{planned:rotation(minute),standby:[]}:
  env.TASKS?await scheduledPlan(db,minute,at).catch(()=>({planned:planBoards(minute),standby:[]})):
  {planned:budgetRotation(minute),standby:[]}
 const keys=standby.length?[...planned,...standby,...planned.slice(12).concat(standby).map(k=>'fail-'+k)]:[...planned]
 for(const k of planned)if(provider(k)==='workday')keys.push('wd-limit:'+k)
 const stamps=await all(db,"SELECT k,v FROM meta WHERE k IN (SELECT value FROM json_each(?))",JSON.stringify(keys))
 return refillBoards(planned,standby,stamps,at)
}
export async function indexBoards(db){
 if(await one(db,"SELECT 1 FROM meta WHERE k='idx-020'"))return
 await exec(db,'CREATE INDEX IF NOT EXISTS jobs_company_seen ON jobs(company,seen)')
 await exec(db,"INSERT OR IGNORE INTO meta(k,v) VALUES('idx-020',1)")
}
async function coverage(db,at){
 let n=0
 for(let i=0;i<catalog.length;i+=800){
  const r=await one(db,'SELECT count(*) n FROM meta WHERE k IN (SELECT value FROM json_each(?)) AND v>?',JSON.stringify(catalog.slice(i,i+800)),at-DAY)
  n+=r.n
 }
 await exec(db,"INSERT OR REPLACE INTO meta(k,v) VALUES('boards-count',?),('boards-at',?)",n,at)
}
export async function tick(env,at=Date.now(),publish=null){
 const db=env.DB
 const claimed=await db.prepare("INSERT INTO meta(k,v) VALUES('scan-slot',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v<excluded.v RETURNING v").bind(Math.floor(at/60000)).first()
 if(!claimed)return
 if(!await one(db,"SELECT 1 FROM meta WHERE k='initial-015'")){
  try{await initializeBoards(db,{},Date.now())}catch{console.warn('Public sample sync incomplete')}
 }
 await indexBoards(db)
 const queue=await dueBoards(env,claimed.v,at)
 // Three fetches at a time. One employer's outage does not block other sites.
 const lane=async()=>{while(queue.length){
  const b=queue.shift()
  try{await refresh(db,b)}catch{await exec(db,'INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)','fail-'+b,at).catch(()=>{})}
 }}
 const runSearch=async()=>{
 const due=await all(db,'SELECT id FROM accounts WHERE enabled=1 AND last_run<? AND lease_until<? ORDER BY last_run,id LIMIT ?',at-300000,at,publish?240:6);
 if(publish)return publish(due.map(x=>x.id))
 const search=async()=>{while(due.length){
  const a=due.shift()
  try{await processAccount(db,a.id,'scheduled')}catch{console.warn('Account run incomplete')}
 }}
 await Promise.all([search(),search()])
 }
 const runs=await Promise.allSettled([runSearch(),lane(),lane(),lane()])
 if(runs.some(r=>r.status==='rejected'))throw Error('Scheduled lane failed')
 if(claimed.v%30===0||!await one(db,"SELECT 1 FROM meta WHERE k='boards-at' AND v>?",at-3600000))await coverage(db,at).catch(()=>console.warn('Refresh count unavailable'))
 await db.batch([db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('tick',?)").bind(at),db.prepare('DELETE FROM sessions WHERE expires<?').bind(at),db.prepare('DELETE FROM pending WHERE expires<?').bind(at),db.prepare('DELETE FROM runs WHERE at<?').bind(at-2592000000)]);
}
