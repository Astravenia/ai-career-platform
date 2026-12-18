import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
async function fixture(t){
 if(process.env.DESK_BUSINESS_D1==='1'){
  const {getPlatformProxy}=await import('wrangler')
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'focus-'))
  const configPath=join(dir,'wrangler.json')
  writeFileSync(configPath,JSON.stringify({name:'business-fixture',compatibility_date:'2026-01-01',d1_databases:[{binding:'DB',database_name:'fixture',database_id:'fixture'}]}))
  const proxy=await getPlatformProxy({configPath,persist:false})
  t.after(async()=>{await proxy.dispose();rmSync(dir,{recursive:true,force:true})})
  const schema=readFileSync('schema.sql','utf8').replace(/--[^\n]*/g,'')
  for(const stmt of schema.split(';'))if(stmt.trim())await proxy.env.DB.prepare(stmt).run()
  return proxy.env.DB
 }
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 t.after(()=>d.close())
 return {prepare:q=>{const s=d.prepare(q);return {first:()=>s.get(),bind:(...v)=>({run:()=>s.run(...v),first:()=>s.get(...v),all:async()=>({results:s.all(...v)})})}},
  batch:xs=>{d.exec('BEGIN');try{const r=xs.map(s=>s.run());d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}}
}

import {inventory} from '../src/inventory.mjs'
import {refresh,budgetRotation,dueBoards} from '../src/queue.mjs'
import {storeBoard} from '../src/postings.mjs'
import {DAY} from '../public/freshness.mjs'
import {sources,provider,compatibleCompanies,upstreamSlug} from '../public/catalog.mjs'


import {workdayDay,fetchBoard} from '../src/feeds.mjs'
import {recentDataJobs,dateMatches,searchJobs} from '../public/discovery.mjs'
import {dateLabel} from '../public/freshness.mjs'
import {recommendations} from '../src/postings.mjs'
const time=Date.parse('2026-12-15T18:30:00Z'),baseURL='https://hpe.wd5.myworkdayjobs.com/jobsathpe'
const item={id:'R112',title:'Associate Data Analyst',postedOn:'Posted Yesterday',publicUrl:baseURL+'/job/Seattle/Analyst_R112'}
const posting={jobReqId:item.id,title:item.title,postedOn:item.postedOn,externalUrl:item.publicUrl,canApply:true,posted:true,country:{descriptor:'United States of America'},startDate:'2026-12-14'}
const row={title:item.title,locationsText:'Seattle, WA',postedOn:item.postedOn,externalPath:'/job/Seattle/Analyst_R112',bulletFields:['R112']}
test('Workday needs live identity and corroborated date, with no invented time of day',()=>{
 assert.equal(workdayDay(item,posting,time),'2026-12-14T00:00:00+14:00')
 for(const patch of [{jobReqId:'other'},{title:'Analyst'},{posted:false},{canApply:false},{postedOn:'Posted Today'},{postedOn:'Unknown'},{externalUrl:'https://example.org/'},{country:{}},{startDate:'2026-02-31'},{startDate:'2026-12-16'},{startDate:'2026-10-02'},{endDate:'2026-12-12'}])
  assert.equal(workdayDay(item,{...posting,...patch},time),null)
})
test('Workday targeted search restores a buried job independently of current PDF, permits, views and a different user’s skip',async t=>{
 const db=await fixture(t)
 let calls=0
 const request=async(url,o)=>{
  calls++
  if(o.method==='POST')return Response.json({total:40,jobPostings:JSON.parse(o.body).searchText==='data analyst'?[row]:[]})
  return Response.json({jobPostingInfo:posting})
 }
 await refresh(db,'hpe',request,time)
 assert.equal(calls,4)
 const report=await inventory(db,time,true)
 assert.equal(report.byChannel.workday.week,1);assert.equal(report.day,0)
 assert(!compatibleCompanies.includes(sources.hpe))
 const browse=id=>recommendations(db,{id,prefs:null,current_pdf:null},[],time+1,'all')
 for(const id of ['a','b']){
  await db.prepare('INSERT INTO accounts(id,login_hash,created) VALUES(?,?,?)').bind(id,id,time).run()
  await db.prepare('INSERT INTO recommendation_views VALUES(?,?,?,?)').bind(id,'hpe:R112',time,Number(id==='a')).run()
 }
 assert.equal((await browse('a')).length,0)
 const [job]=await browse('b')
 assert.equal(job.shown,time)
 assert.equal(recentDataJobs([], [job],time).length,1)
 assert.match(dateLabel(job,time),/2026-12-14/)
 assert.equal(dateMatches(job,'calendar',time),true)
 assert.equal(dateMatches(job,'1',time),false)
 assert.equal(dateMatches(job,'7',time),true)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM applications').bind().first()).n,0)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM dispatches').bind().first()).n,0)
})
test('No synthetic posting day on a failed request, no result on confirmed closure and bounded lookups',async()=>{
 for(const state of ['closed','missing','limited']){
  let reads=0
  const rows=await fetchBoard('hpe',async(url,o)=>{
   if(o.method==='POST'){
    if(state==='limited'&&JSON.parse(o.body).searchText==='analyst')return new Response(null,{status:429})
    return Response.json({total:1,jobPostings:[row]})
   }
   reads++
   return state==='closed'?Response.json({jobPostingInfo:{...posting,canApply:false}}):new Response(null,{status:503})
  },[],time)
  assert.equal(reads,state==='limited'?0:1)
  if(state==='closed')assert.equal(rows.length,0)
  else assert.equal(rows[0].first_published,null)
 }
})
test('Data feed merges viewed roles once, filters the senior level and keeps search and application outcomes separate',()=>{
 const junior={id:'a',title:item.title,company:'Example',location:'Remote',published:time-5000,dated:1,score:80,seen:time}
 const other={...junior,id:'b',title:'Operations Analyst',explore:true}
 const unseen={...junior,id:'c',dated:0,published:null,first_seen:time-6000}
 const pool=recentDataJobs([junior,unseen,{...junior,id:'d',title:'Senior Data Scientist'},...['skipped','stage','status','receiptAt'].map(k=>({...junior,id:k,[k]:true}))],[other,junior,{...other,id:'e',seen:time-DAY}],time)
 assert.equal(pool.length,4)
 assert.deepEqual(searchJobs(pool,{days:'7',noSenior:true,order:'opportunity'},time),[junior,other])
 assert.deepEqual(searchJobs(pool,{days:'found'},time),[unseen])
 assert.deepEqual(searchJobs(pool,{query:'entry-level data analyst posted in the past 24 hours'},time),[junior])
 assert.equal(dateMatches({...junior,published:time+1000},'1',time),false)
})

import {missingWorkdayBoards} from '../src/supply.mjs'
test('Spare checks never require auto-apply, skip seniors and respect the board cooldown',async t=>{
 const db=await fixture(t),before=time-2*3600000
 const item={title:'Data Analyst',id:'R876',location:{name:'Seattle, WA'},first_published:null}
 await storeBoard(db,'hpe',[{...item,publicUrl:baseURL+'/job/Seattle/Analyst_R876'}],before)
 await storeBoard(db,'target',[{...item,title:'Senior Data Analyst',publicUrl:'https://target.wd5.myworkdayjobs.com/targetcareers/job/Seattle/Analyst_R876'}],before)
 assert.deepEqual(await missingWorkdayBoards(db,time,0),[])
 assert.deepEqual(await missingWorkdayBoards(db,before+1200,2),[])
 assert.deepEqual(await missingWorkdayBoards(db,time,2),['hpe'])
 assert.deepEqual(await missingWorkdayBoards(db,time+3600000,2),[])
 assert.deepEqual(await missingWorkdayBoards(db,time+7*3600000,1),['hpe'])
 assert.deepEqual(await missingWorkdayBoards(db,time+DAY,1),[])
})

import {freshResults} from '../public/discovery.mjs'
test('Unspecified level alternatives keep time, geography, safeguards and application state separate',()=>{
 const query='entry-level data analyst posted in the past 24 hours'
 const role={id:'r',title:'Data Analyst',company:'Acme',location:'Seattle, WA',dated:1,published:time-9000,seen:time,score:20}
 const variants=[{published:time-DAY},{published:null,dated:0},{location:'Chicago, IL'},{caution:'Experience requirement'},
  ...['Senior Data Analyst','Data Analyst II','Expert Data Analyst','Data Analyst Intern','Data Analyst 5+ years','Developer'].map(title=>({title}))]
 const pool=[role,...variants.map((v,i)=>({...role,...v,id:'v'+i}))]
 const input={query,location:'WA',days:'7'}
 const before=JSON.stringify(pool)
 assert.deepEqual(freshResults(pool,input,time),{matches:[],alternatives:[role]})
 assert.equal(JSON.stringify(pool),before)
 for(const extra of [{duties:true},{remote:true},{focus:true},{level:'senior'},{days:'found'},{role:'Data Scientist'}])
  assert.deepEqual(freshResults(pool,{...input,...extra},time).alternatives,[])
 assert.deepEqual(freshResults([role],{level:'entry',query:'data analyst'},time).alternatives,[role])
})
test('A matching junior title takes precedence and other empty searches never broaden',()=>{
 const item={title:'Data Analyst',company:'Example',published:time-1000,dated:1}
 const jr={...item,title:'Junior Data Analyst'}
 assert.deepEqual(freshResults([item,jr],{query:'entry level data analyst'},time),{matches:[jr],alternatives:[]})
 assert.deepEqual(freshResults([item],{query:'business engineer'},time),{matches:[],alternatives:[]})
})

const multiple={...row,locationsText:'4 Locations'}
const primary={...posting,location:'Seattle, WA'}
test('Workday count-only sites need a dated open US detail and never create an application',async t=>{
 const db=await fixture(t)
 const request=async(url,o)=>o.method==='POST'
  ?Response.json({total:1,jobPostings:[multiple]})
  :Response.json({jobPostingInfo:primary})
 for(const stamp of [time,time+60000])await refresh(db,'hpe',request,stamp)
 const report=await inventory(db,time+60000,true)
 assert.deepEqual(report.byChannel.workday,{boards:1,openings:1,dated:1,week:1,day:0})
 const job=await db.prepare('SELECT location,url FROM jobs WHERE id=?').bind('hpe:R112').first()
 assert.equal(job.location,primary.location)
 assert.equal(job.url,primary.externalUrl)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM applications').bind().first()).n,0)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM dispatches').bind().first()).n,0)
 assert(!compatibleCompanies.includes(sources.hpe))
})
test('Unresolved sites never escape on failure, mismatched detail, invalid dates or either search rate limit',async()=>{
 for(const patch of [null,{location:null},{location:'4 Locations'},{location:'Toronto, Canada'},
  {country:{descriptor:'Canada'}},{jobReqId:'different'},{externalUrl:'https://example.org/job'},
  {title:'Other'},{posted:false},{canApply:false},{startDate:'2026-02-30'},{endDate:'2026-12-01'},{postedOn:'Posted Today'}]){
  const rows=await fetchBoard('hpe',async(url,o)=>o.method==='POST'
    ?Response.json({total:1,jobPostings:[multiple]})
    :patch?Response.json({jobPostingInfo:{...primary,...patch}}):new Response(null,{status:503}),[],time)
  assert.equal(rows.length,0)
 }
 for(const blocked of ['analyst','data analyst']){
  let reads=0
  const rows=await fetchBoard('hpe',async(url,o)=>{
   if(o.method!=='POST'){reads++;return Response.json({jobPostingInfo:primary})}
   return JSON.parse(o.body).searchText===blocked?new Response(null,{status:429}):Response.json({total:40,jobPostings:[multiple]})
  },[],time)
  assert.equal(reads,0)
  assert.equal(rows.length,0)
 }
})
test('Workday keeps two checks, prefers concrete locations on ties and ignores unrelated work',async()=>{
 const calls=[]
 const job=(id,title,locationsText)=>({...row,externalPath:'/job/Seattle/Role_'+id,bulletFields:[id],title,locationsText})
 const page=[job('R1','Contract Analyst','Seattle, WA'),job('R2','Data Analyst','2 Locations'),
  job('R3','Data Analyst','Seattle, WA'),job('R4','Data Analyst','3 Locations'),job('R5','Software Engineer','4 Locations')]
 const rows=await fetchBoard('hpe',async(url,o)=>{
  if(o.method==='POST')return Response.json({total:page.length,jobPostings:page})
  const hit=page.find(j=>url.endsWith(j.externalPath))
  calls.push(hit.bulletFields[0])
  return Response.json({jobPostingInfo:{...primary,title:hit.title,jobReqId:hit.bulletFields[0],externalUrl:baseURL+hit.externalPath}})
 },[],time)
 assert.deepEqual(calls,['R3','R2'])
 assert.deepEqual(rows.filter(j=>j.first_published).map(j=>j.id).sort(),['R2','R3'])
 assert(!rows.some(j=>/Locations/.test(j.location.name)))
})
test('An ambiguous duplicate cannot replace a concrete US result even when targeted search is limited',async()=>{
 for(const first of [true,false]){
  const rows=await fetchBoard('hpe',async(url,o)=>{
   if(o.method!=='POST')return new Response(null,{status:503})
   const q=JSON.parse(o.body).searchText
   if(q==='data analyst')return new Response(null,{status:429})
   const hit=(q==='data')===first?row:multiple
   return Response.json({total:40,jobPostings:[{...hit,title:'Data Scientist'}]})
  },[],time)
  assert.equal(rows.length,1)
  assert.equal(rows[0].location.name,row.locationsText)
  assert.equal(rows[0].first_published,null)
 }
})
test('A count alone cannot displace dated US listings even when it has a stronger title',async()=>{
 const ids=[]
 const known=id=>({...row,externalPath:'/job/Seattle/Analyst_'+id,bulletFields:[id],title:'Senior Data Analyst'})
 const page=[multiple,known('R11'),known('R12')]
 const rows=await fetchBoard('hpe',async(url,o)=>{
  if(o.method==='POST')return Response.json({total:page.length,jobPostings:page})
  const hit=page.find(j=>url.endsWith(j.externalPath))
  ids.push(hit.bulletFields[0])
  return Response.json({jobPostingInfo:{...primary,title:hit.title,jobReqId:hit.bulletFields[0],externalUrl:baseURL+hit.externalPath}})
 },[],time)
 assert.deepEqual(ids,['R11','R12'])
 assert.deepEqual(rows.filter(j=>j.first_published).map(j=>j.id),ids)
})

function workdayResponse(detail,listing=row){
 return async (url,o)=>o.method==='POST'
  ?Response.json({total:1,jobPostings:[listing]})
  :detail===null?new Response(null,{status:503}):Response.json({jobPostingInfo:detail})
}
test('Confirmed Workday closures leave discovery and inventory without erasing skips or other partial results',async t=>{
 const db=await fixture(t)
 const browse=async now=>(await recommendations(db,{id:'reader',prefs:null,current_pdf:null},[],now,'all')).map(j=>j.id).sort()
 await storeBoard(db,'hpe',[{...item,id:'R113',title:'Data Engineer',location:{name:'Seattle, WA'},publicUrl:baseURL+'/job/Seattle/Engineer_R113'}],time-1)
 await refresh(db,'hpe',workdayResponse(posting),time)
 await db.prepare('INSERT INTO accounts(id,login_hash,created) VALUES(?,?,?)').bind('other','other',time).run()
 await db.prepare('INSERT INTO recommendation_views VALUES(?,?,?,?)').bind('other','hpe:R112',time,1).run()
 assert.deepEqual(await browse(time),['hpe:R112','hpe:R113'])
 assert.equal((await inventory(db,time)).week,1)
 await refresh(db,'hpe',workdayResponse({...posting,canApply:false}),time+1)
 assert.deepEqual(await browse(time+1),['hpe:R113'])
 assert.equal((await inventory(db,time+1)).week,0)
 await refresh(db,'hpe',workdayResponse(posting),time+2)
 assert.deepEqual(await browse(time+2),['hpe:R112','hpe:R113'])
 assert.equal((await db.prepare('SELECT first_seen FROM posting_meta WHERE id=?').bind('hpe:R112').first()).first_seen,time)
 const skipped=await recommendations(db,{id:'other',prefs:null,current_pdf:null},[],time+2,'all')
 assert.deepEqual(skipped.map(j=>j.id),['hpe:R113'])
 await refresh(db,'hpe',workdayResponse({...posting,posted:false},multiple),time+3)
 assert.deepEqual(await browse(time+3),['hpe:R113'])
})
test('Late, ambiguous and mismatched Workday details cannot retire another listing',async t=>{
 const db=await fixture(t)
 const closed={...posting,posted:false}
 await refresh(db,'hpe',workdayResponse(posting),time)
 for(const detail of [null,{...closed,title:'Other'},{...closed,jobReqId:'R999'},{...closed,externalUrl:baseURL}]){
  await refresh(db,'hpe',workdayResponse(detail),time+1)
  assert.equal((await inventory(db,time+1)).openings,1)
 }
 await refresh(db,'hpe',workdayResponse(posting),time+5)
 await refresh(db,'hpe',workdayResponse(closed),time+4)
 assert.equal((await inventory(db,time+5)).week,1)
 await storeBoard(db,'hpe',Object.assign([],{partial:true}),time+8)
 await refresh(db,'hpe',workdayResponse(closed),time+7)
 assert.equal((await inventory(db,time+8)).week,1)
 for(const patch of [{title:'Another Analyst'},{externalPath:'/job/Other/Analyst_R112'}]){
  await refresh(db,'hpe',workdayResponse({...closed,title:patch.title||row.title,externalUrl:baseURL+(patch.externalPath||row.externalPath)},{...row,...patch}),time+9)
  assert.equal((await inventory(db,time+9)).openings,1)
 }
})

test('Truncated Workday searches spend two checks on recent data targets before unrelated engineers and internships',async t=>{
 const db=await fixture(t)
 const job=(id,title,locationsText='Seattle, WA',postedOn=row.postedOn)=>({...row,title,locationsText,postedOn,bulletFields:[id],externalPath:'/job/Seattle/Role_'+id})
 const broad=[job('R1','Full Stack Engineer'),job('R2','Data Scientist Intern'),job('R3','Principal Data Scientist'),
  job('R4','Data Scientist','Seattle, WA','Posted 7 Days Ago')]
 const narrow=[job('R5','Financial Analyst'),job('R6','Junior Business Analyst')]
 const queries=[],reads=[]
 await refresh(db,'hpe',async(url,o)=>{
  if(o.method==='POST'){
   const q=JSON.parse(o.body).searchText
   queries.push(q)
   return Response.json({total:50,jobPostings:q==='data'?broad:narrow})
  }
  const hit=[...broad,...narrow].find(j=>url.endsWith(j.externalPath))
  const id=hit.bulletFields[0]
  reads.push(id)
  return Response.json({jobPostingInfo:{...primary,title:hit.title,jobReqId:id,externalUrl:baseURL+hit.externalPath}})
 },time)
 assert.deepEqual(queries,['data','analyst','data analyst'])
 assert.deepEqual(reads,['R6','R5'])
 const dated=await db.prepare('SELECT id FROM posting_meta WHERE dated=1 ORDER BY id').bind().all()
 assert.deepEqual(dated.results.map(r=>r.id),['hpe:R5','hpe:R6'])
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM applications').bind().first()).n,0)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM dispatches').bind().first()).n,0)
})
test('Workday priority leaves unverified dates empty and unused slots available for other roles',async()=>{
 const calls=[]
 const page=[{...row,title:'Software Engineer',bulletFields:['R1'],externalPath:'/job/Seattle/Engineer_R1'},
  {...row,title:'Data Analyst Intern',bulletFields:['R2'],externalPath:'/job/Seattle/Intern_R2'},row]
 const rows=await fetchBoard('hpe',async(url,o)=>{
  if(o.method==='POST')return Response.json({total:page.length,jobPostings:page})
  const hit=page.find(j=>url.endsWith(j.externalPath))
  calls.push(hit.bulletFields[0])
  return new Response(null,{status:503})
 },[],time)
 assert.deepEqual(calls,['R112','R2'])
 assert.equal(rows.length,3)
 assert(rows.every(j=>j.first_published===null))
})

test('Workday first-search throttle stops the board and preserves the last good snapshot across refresh lanes',async t=>{
 const db=await fixture(t),hour=3600000
 await refresh(db,'hpe',workdayResponse(posting),time-2*hour)
 const seen=async()=>db.prepare("SELECT j.seen,m.dated,m.published FROM jobs j JOIN posting_meta m ON m.id=j.id WHERE j.id=?").bind('hpe:R112').first()
 const before=await seen()
 const calls=[]
 const blocked=async(url,o)=>{
  calls.push(JSON.parse(o.body).searchText)
  return new Response(null,{status:429,headers:{'Retry-After':'7200'}})
 }
 await assert.rejects(refresh(db,'hpe',blocked,time))
 assert.deepEqual(calls,['data'])
 await assert.rejects(refresh(db,'hpe',blocked,time+2*hour-1),/cooldown/)
 assert.deepEqual(calls,['data'])
 assert.deepEqual(await seen(),before)
 assert.equal((await db.prepare("SELECT v FROM meta WHERE k=?").bind('hpe').first()).v,time-2*hour)
 const empty=async()=>Response.json({total:0,jobPostings:[]})
 await refresh(db,'target',empty,time+1)
 await refresh(db,'hpe',empty,time+2*hour)
 assert.equal((await db.prepare("SELECT v FROM meta WHERE k=?").bind('hpe').first()).v,time+2*hour)
})
test('Workday partial throttling honors HTTP dates and leaves spare slots available to other boards',async t=>{
 const db=await fixture(t),until=time+8*3600000
 const calls=[]
 const request=async(url,o)=>{
  calls.push(JSON.parse(o.body).searchText)
  return calls.length===1?Response.json({total:40,jobPostings:[row]}):
   new Response(null,{status:429,headers:{'Retry-After':new Date(until).toUTCString()}})
 }
 await refresh(db,'hpe',request,time)
 assert.deepEqual(calls,['data','analyst'])
 assert.equal((await db.prepare('SELECT dated FROM posting_meta WHERE id=?').bind('hpe:R112').first()).dated,0)
 assert.deepEqual(await missingWorkdayBoards(db,time+2*3600000,1),[])
 assert.deepEqual(await missingWorkdayBoards(db,until,1),['hpe'])
})
test('Workday detail throttle stops remaining lookups and malformed delays use a one-hour cooldown',async t=>{
 const db=await fixture(t)
 const hits=[row,{...row,externalPath:'/job/Seattle/Role_R2',bulletFields:['R2']}]
 let reads=0
 const request=async(url,o)=>{
  if(o.method==='POST')return Response.json({total:2,jobPostings:hits})
  reads++
  return new Response(null,{status:429,headers:{'Retry-After':'not-a-date'}})
 }
 await refresh(db,'hpe',request,time)
 assert.equal(reads,1)
 await assert.rejects(refresh(db,'hpe',request,time+3599999),/cooldown/)
 assert.equal(reads,1)
 await refresh(db,'hpe',request,time+3600000)
 assert.equal(reads,2)
})
test('Ordinary Workday errors still allow a secondary search and an immediate recovery',async t=>{
 const db=await fixture(t)
 const request=async(url,o)=>o.method==='POST'&&JSON.parse(o.body).searchText==='data'?
  new Response(null,{status:503}):workdayResponse(posting)(url,o)
 await refresh(db,'hpe',request,time)
 await refresh(db,'hpe',request,time+1)
 assert.equal((await inventory(db,time+1,true)).byChannel.workday.dated,1)
})
test('Workday delayed responses cannot shorten an active cooldown or mark a failed board fresh',async t=>{
 const db=await fixture(t)
 let minute=0
 while(minute<2000&&!budgetRotation(minute).includes('hpe'))minute++
 const plan=budgetRotation(minute)
 assert(plan.includes('hpe'))
 let release,entered
 const gate=new Promise(resolve=>{release=resolve})
 const started=new Promise(resolve=>{entered=resolve})
 const busy=seconds=>new Response(null,{status:429,headers:{'Retry-After':String(seconds)}})
 const late=refresh(db,'hpe',async()=>{entered();await gate;return busy(1)},time)
 await started
 try{await assert.rejects(refresh(db,'hpe',async()=>busy(10800),time+1),/429/)}
 finally{release()}
 await assert.rejects(late,/429/)
 assert.deepEqual(await dueBoards({DB:db},minute,time+10800000),plan.filter(k=>k!=='hpe'))
 assert.deepEqual(await dueBoards({DB:db},minute,time+10800001),plan)
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM meta WHERE k=?').bind('hpe').first()).n,0)
})

test('Expired Lever listings leave both recheck slots for visible jobs without renewing their evidence',async t=>{
 const db=await fixture(t)
 const board=Object.keys(sources).find(b=>provider(b)==='lever')
 const rows=[1,2,3,4].map(n=>{
  const id='11000000-0000-4000-b000-'+String(n).padStart(12,'0')
  const hostedUrl='https://jobs.lever.co/'+upstreamSlug(board)+'/'+id
  return {id,hostedUrl,applyUrl:hostedUrl+'/apply',text:'Data Analyst',country:'US',categories:{location:'Seattle'},createdAt:time-n}
 })
 const dates=[time-60*DAY,time-30*DAY,time-2*DAY,time-DAY]
 let calls=[]
 async function scan(at){
  calls=[]
  await refresh(db,board,async url=>{
   if(url.startsWith('https://api.lever.co/'))return Response.json(rows)
   const i=rows.findIndex(r=>r.hostedUrl===url)
   calls.push(i)
   const doc={'@context':'https://schema.org','@type':'JobPosting',title:rows[i].text,datePosted:new Date(dates[i]).toISOString()}
   return new Response('<meta property="og:url" content="'+url+'"><a href="'+url+'/apply">Apply</a><script type="application/ld+json">'+JSON.stringify(doc)+'</script>',{headers:{'content-type':'text/html'}})
  },at)
  return inventory(db,at)
 }
 await scan(time)
 assert.deepEqual(calls,[0,1])
 assert.equal((await scan(time+DAY/2)).week,2)
 assert.deepEqual(calls,[2,3])
 const report=await scan(time+1.5*DAY)
 assert.deepEqual(calls,[2,3])
 assert.deepEqual([report.openings,report.dated,report.week,report.day],[2,2,2,0])
 const meta=await db.prepare('SELECT published,dated FROM posting_meta ORDER BY id').bind().all()
 assert.deepEqual(meta.results.map(x=>x.published),dates)
 assert.deepEqual(meta.results.map(x=>x.dated),[0,0,1,1])
 await scan(time+2*DAY)
 assert.deepEqual(calls,[])
 rows[0].text='Business Analyst'
 await scan(time+2*DAY+1)
 assert.deepEqual(calls,[0])
 await scan(time+7*DAY)
 assert.ok(calls.includes(1))
 assert.equal((await db.prepare('SELECT count(*) n FROM applications').bind().first()).n,0)
})

test('Lever first pass uses the two detail slots on recent hints but only counts verified publication',async t=>{
 const db=await fixture(t)
 const board=Object.keys(sources).find(b=>provider(b)==='lever')
 const rows=['Data Analyst','Business Analyst','Senior Data Scientist','Senior Software Engineer'].map((text,i)=>{
  const id='21000000-0000-4000-b000-'+String(i+1).padStart(12,'0')
  const hostedUrl='https://jobs.lever.co/'+upstreamSlug(board)+'/'+id
  return {id,text,hostedUrl,applyUrl:hostedUrl+'/apply',country:'US',categories:{location:'Seattle'},createdAt:time-[60,40,8,11][i]*DAY}
 })
 const calls=[]
 const request=async url=>{
  if(url.startsWith('https://api.'))return Response.json(rows)
  const i=rows.findIndex(r=>r.hostedUrl===url)
  calls.push(i)
  const doc={'@context':'https://schema.org','@type':'JobPosting',title:rows[i].text}
  if(i!==3)doc.datePosted=new Date(time-[60,40,2][i]*DAY).toISOString()
  return new Response('<meta property="og:url" content="'+url+'"><a href="'+url+'/apply">Apply</a><script type="application/ld+json">'+JSON.stringify(doc)+'</script>',{headers:{'content-type':'text/html'}})
 }
 await refresh(db,board,request,time)
 assert.deepEqual(calls,[2,3])
 const report=await inventory(db,time)
 assert.deepEqual([report.openings,report.dated,report.week,report.day],[4,1,1,0])
 await refresh(db,board,request,time+3600000)
 assert.deepEqual(calls,[2,3,1,0])
 const next=await inventory(db,time+3600000)
 assert.deepEqual([next.openings,next.dated,next.week,next.day],[2,1,1,0])
 assert.equal((await db.prepare('SELECT count(*) n FROM applications').bind().first()).n,0)
})
