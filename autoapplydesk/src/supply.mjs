import {extractSkills} from '../public/student.mjs'
import {target} from './refresh-target.mjs'
export {target}
import {analystTitle,duties} from '../public/duties.mjs'
import {compatibleCompanies,sources,smallBoard,provider} from '../public/catalog.mjs'
import {DAY,eligible} from '../public/freshness.mjs'
import {description} from './descriptions.mjs'
import {constraints} from './hosted.mjs'
import {one,exec,all,refresh} from './queue.mjs'

export const tables=[
 'CREATE TABLE IF NOT EXISTS analyst_evidence(job TEXT PRIMARY KEY, title TEXT NOT NULL, checked INTEGER NOT NULL, retry INTEGER NOT NULL, evidence TEXT NOT NULL, risk TEXT NOT NULL)',
 'CREATE INDEX IF NOT EXISTS by_publish22 ON posting_meta(published)',
 'CREATE INDEX IF NOT EXISTS by_checked22 ON analyst_evidence(checked)',
 'CREATE TABLE IF NOT EXISTS focus22(board TEXT PRIMARY KEY, newest INTEGER NOT NULL, attempted INTEGER NOT NULL DEFAULT 0)',
 'CREATE INDEX IF NOT EXISTS by_attempt22 ON focus22(attempted)'
]
const supported=new Set(compatibleCompanies)
const hour=3600000
// Refresh small and active employers without taking slots away from broad discovery.
export async function hotBoards(db,now){
 const list=await all(db,"SELECT f.board,f.newest FROM focus22 f LEFT JOIN meta m ON m.k=f.board WHERE f.newest>? AND f.attempted<? AND coalesce(m.v,0)<? ORDER BY f.attempted ASC,f.newest DESC,f.board LIMIT 48",now-7*DAY,now-hour,now-hour)
 const seen=new Set()
 const sorted=list.filter(x=>Object.hasOwn(sources,x.board)&&supported.has(sources[x.board]))
 const priority=sorted.filter(x=>x.newest>=now-DAY&&smallBoard(x.board)).slice(0,3)
 for(const {board} of [...priority,...sorted])if(seen.size<6)seen.add(board)
 if(seen.size)await exec(db,"UPDATE focus22 SET attempted=? WHERE board IN (SELECT value FROM json_each(?))",now,JSON.stringify([...seen]))
 return [...seen]
}
export async function indexHot(db,now){
 // Reconcile the focus index from a single recent-public-posting snapshot.
 // Missing, withdrawn, unverified and no-longer-targeted rows cannot keep
 // an employer in this extra lane for the remainder of the seven days.
 const hits=await all(db,"SELECT j.id,j.title,m.published FROM posting_meta m INDEXED BY by_publish22 JOIN jobs j ON j.id=m.id WHERE m.published>? AND m.published<=? AND m.dated=1 AND j.seen>? AND j.seen<=?",now-7*DAY,now,now-DAY,now)
 const newest=new Map()
 for(const row of hits){
  const k=row.id.split(':')[0]
  if(target(row)&&supported.has(sources[k]))newest.set(k,Math.max(newest.get(k)||0,row.published))
 }
 const prior=await all(db,'SELECT board FROM focus22')
 const gone=prior.map(r=>r.board).filter(k=>!newest.has(k))
 const records=[...newest],batch=[]
 // A single transaction preserves attempt history, and a slower rebuild
 // must not overwrite a more recent one.
 const guard="coalesce((SELECT v FROM meta WHERE k='focus22-at'),0)<=?"
 for(let i=0;i<records.length;i+=500)batch.push(db.prepare("INSERT INTO focus22(board,newest) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?) WHERE "+guard+" ON CONFLICT(board) DO UPDATE SET newest=excluded.newest WHERE excluded.newest<>focus22.newest").bind(JSON.stringify(records.slice(i,i+500)),now))
 for(let i=0;i<gone.length;i+=500)batch.push(db.prepare("DELETE FROM focus22 WHERE board IN (SELECT value FROM json_each(?)) AND "+guard).bind(JSON.stringify(gone.slice(i,i+500)),now))
 batch.push(db.prepare("DELETE FROM analyst_evidence WHERE checked<? AND "+guard).bind(now-8*DAY,now))
 batch.push(db.prepare("INSERT INTO meta VALUES('focus22-at',?) ON CONFLICT(k) DO UPDATE SET v=max(v,excluded.v)").bind(now))
 await db.batch(batch)
}
export function publicFacts(j,text){
 const evidence=duties(j.title,text)
 const flags=constraints({level:'graduate',work:'yes',sponsor:'yes'},text)
 const risk=[]
 if(flags.some(x=>/years of experience/i.test(x))){
  const flex=constraints({level:'graduate',roles:['Data Analyst'],filters:{dataTrack:true},work:'yes',sponsor:'yes'},text,j.title)
  risk.push(flex.some(x=>/years of experience|title specifies/i.test(x))?'experience':'two-years')
 }
 if(flags.some(x=>/sponsorship restriction/i.test(x)))risk.push('sponsor')
 if(flags.some(x=>/clearance|export license|employer.s restrictions/i.test(x)))risk.push('restrictions')
 return {evidence,risk:risk.join(' ')}
}
export async function enrichRecent(db,now,read=description){
 const pool=await all(db,"SELECT j.*,m.dated,m.published FROM posting_meta m INDEXED BY by_publish22 JOIN jobs j ON j.id=m.id LEFT JOIN analyst_evidence e ON e.job=j.id WHERE m.published>? AND m.published<=? AND j.seen>? AND m.dated=1 AND (e.job IS NULL OR e.title<>j.title OR e.retry<=?) ORDER BY m.published DESC",now-7*DAY,now,now-DAY,now)
 const options=pool.filter(j=>eligible(j,now)&&analystTitle(j.title))
 options.sort((a,b)=>Number(supported.has(b.company))-Number(supported.has(a.company)))
 const companies=new Set()
 const selected=[]
 for(const j of options){
  if(companies.has(j.company))continue
  selected.push(j);companies.add(j.company)
  if(selected.length===5)break
 }
 if(selected.length<5&&await one(db,"SELECT 1 FROM permits p JOIN accounts a ON a.id=p.uid AND p.revision=a.revision AND p.pdf=a.current_pdf WHERE a.enabled=1 AND p.since<=? AND p.expires>? AND json_type(a.prefs,'$.filters.allowUndated')='true' AND json_type(a.prefs,'$.filters.dataTrack')='true' LIMIT 1",now,now)){
  const extra=await all(db,"SELECT j.* FROM posting_meta m INDEXED BY by_publish22 JOIN jobs j ON j.id=m.id LEFT JOIN analyst_evidence e ON e.job=j.id WHERE m.published IS NULL AND m.dated=0 AND m.first_seen>? AND m.first_seen<=? AND j.seen>? AND (e.job IS NULL OR e.title<>j.title OR e.retry<=?) ORDER BY m.first_seen DESC",now-7*DAY,now,now-DAY,now)
  for(const j of extra){
   if(companies.has(j.company)||!supported.has(j.company)||!analystTitle(j.title))continue
   selected.push(j);companies.add(j.company)
   if(selected.length===5)break
  }
 }
 // Use only unused description slots. Preserve existing analyst priority.
 for(const j of pool){
  if(selected.length>=5)break
  if(companies.has(j.company)||!eligible(j,now)||/\b(?:senior|principal|staff|director|manager|lead|sr)\b/i.test(j.title))continue
  selected.push(j);companies.add(j.company)
 }
 let checked=0,positive=0
 await Promise.all(selected.map(async j=>{
  let tags=null,evidence='',risk='',retry=now+hour
  try{
   const text=await read(j)
   tags=extractSkills(text)
   const facts=publicFacts(j,text)
   evidence=facts.evidence;risk=facts.risk;retry=now+12*hour;checked++
   if(evidence)positive++
  }catch{risk='unavailable'}
  await exec(db,"INSERT INTO analyst_evidence VALUES(?,?,?,?,?,?) ON CONFLICT(job) DO UPDATE SET checked=excluded.checked,title=excluded.title,retry=excluded.retry,evidence=excluded.evidence,risk=excluded.risk WHERE excluded.checked>analyst_evidence.checked",j.id,j.title,now,retry,evidence,risk)
  if(tags)await exec(db,'INSERT INTO job_skills SELECT job,checked,? FROM analyst_evidence WHERE job=? AND checked=? ON CONFLICT(job) DO UPDATE SET checked=excluded.checked,tags=excluded.tags WHERE excluded.checked>=job_skills.checked',JSON.stringify(tags),j.id,now)
 }))
 return {checked,positive}
}
// Fill spare public-refresh slots only. No account or permit is needed.
// A short queue of undated US data roles gets priority over broad searches.
export async function missingWorkdayBoards(db,now,slots){
 if(slots<1)return []
 const rows=await all(db,`WITH undated AS (
  SELECT substr(j.id,1,instr(j.id,':')-1) board,j.title,m.first_seen
  FROM posting_meta m INDEXED BY by_publish22 JOIN jobs j ON j.id=m.id
  WHERE m.published IS NULL AND m.dated=0 AND j.seen>? AND j.seen<=?
  AND j.url LIKE 'https://%.myworkdayjobs.com/%' AND m.first_seen<=?
  AND (j.title LIKE '%analyst%' OR j.title LIKE '%data scien%')
 ) SELECT u.* FROM undated u LEFT JOIN meta a ON a.k='wd-refresh:'||u.board
 LEFT JOIN meta b ON b.k=u.board
 LEFT JOIN meta c ON c.k='wd-limit:'||u.board
 WHERE coalesce(a.v,0)<? AND coalesce(b.v,0)<? AND coalesce(c.v,0)<=? ORDER BY
 (u.title LIKE '%data analyst%') DESC, u.first_seen DESC, u.board`,
 now-DAY,now,now,now-6*hour,now-hour,now)
 const boards=new Set()
 for(const row of rows){
  if(!target(row)||!Object.hasOwn(sources,row.board)||provider(row.board)!=='workday')continue
  boards.add(row.board)
  if(boards.size>=Math.min(3,slots))break
 }
 if(!boards.size)return []
 const claimed=await all(db,`INSERT INTO meta(k,v) SELECT 'wd-refresh:'||value,? FROM json_each(?) WHERE 1
 ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE meta.v<? RETURNING k`,now,JSON.stringify([...boards]),now-6*hour)
 return claimed.map(r=>r.k.slice('wd-refresh:'.length))
}
// Additional queue messages read only public career pages. Slot claim makes
// duplicated deliveries harmless. No resume, answers or account ID is required.
export async function runSupply(env,slot,now=Date.now(),read=description,scan=refresh){
 const db=env.DB
 if(!Number.isSafeInteger(slot)||slot>Math.floor(now/60000)||now-slot*60000>5*60000)return
 const lock=await exec(db,"INSERT INTO meta VALUES('supply22-slot',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE v<excluded.v",slot)
 if(!lock.meta.changes)return
 if(!await one(db,"SELECT 1 FROM meta WHERE k='focus22-at' AND v>?",now-15*60000))await indexHot(db,now)
 const due=await hotBoards(db,now)
 if(due.length<6&&slot%5===0)due.push(...await missingWorkdayBoards(db,now,6-due.length))
 const readings=await enrichRecent(db,now,read)
 let refreshed=0
 const lane=async()=>{while(due.length){const key=due.shift();try{await scan(db,key);refreshed++}catch{}}}
 await Promise.all([lane(),lane(),lane()])
 const key='supply22:'+Math.floor(now/DAY)+':'
 await exec(db,"INSERT INTO meta VALUES(?,?),(?,?),(?,?) ON CONFLICT(k) DO UPDATE SET v=v+excluded.v",key+'refreshed',refreshed,key+'checked',readings.checked,key+'positive',readings.positive)
 await exec(db,"INSERT INTO meta VALUES('supply22-run',?) ON CONFLICT(k) DO UPDATE SET v=max(v,excluded.v)",now)
 return {...readings,refreshed}
}
