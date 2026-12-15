import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sources,provider,upstreamSlug,compatibleCompanies} from '../public/catalog.mjs'
import {rotation} from '../src/queue.mjs'
import {fetchBoard} from '../src/feeds.mjs'
import {enrich} from '../src/postings.mjs'
import {hostedPlan} from '../src/hosted.mjs'
import {totals} from '../public/progress.mjs'
import {DAY,eligible} from '../public/freshness.mjs'
const key=v=>Object.keys(sources).find(b=>provider(b)===v&&compatibleCompanies.includes(sources[b]))
const id='f061fca4-660a-4411-80c3-f69ed554f0a5'
const p={first:'Test',last:'User',phone:'1234567890',email:'test@example.org',work:'yes',sponsor:'yes',level:'graduate',roles:['Data Analyst']}
test('Every directory entry has a turn inside one day, with a second cycle for compatible forms',()=>{
 const cycle=n=>new Set(Array.from({length:n},(_,i)=>rotation(i+997)).flat())
 assert.equal(cycle(800).size,Object.keys(sources).length)
 const rapid=cycle(250)
 assert.ok(Object.keys(sources).filter(k=>compatibleCompanies.includes(sources[k])).every(k=>rapid.has(k)))
})
for(const kind of ['ashby','lever'])test(kind+' requires matching board, job, title, location, date policy and exact form URL',async()=>{
 const k=key(kind),ash=kind==='ashby'
 const url='https://jobs.'+(ash?'ashbyhq.com/':'lever.co/')+upstreamSlug(k)+'/'+id
 const raw={id,jobUrl:url,hostedUrl:url,applyUrl:url+(ash?'/application':'/apply'),title:'Data Analyst',text:'Data Analyst',location:'Seattle',categories:{location:'Seattle'},isListed:true,descriptionPlain:'Report on metrics.',publishedAt:ash?new Date(Date.now()-10000).toISOString():null}
 const doc={job:k+':'+id,company:sources[k],title:raw.title,location:'Seattle',url}
 const request=async()=>Response.json(ash?{jobs:[raw]}:raw)
 const result=await hostedPlan(doc,p,request)
 assert.ok(result.ready)
 assert.equal(result.url,raw.applyUrl)
 if(!ash)assert.ok(!result.source.first_published)
 raw.descriptionPlain='No visa sponsorship'
 assert.equal((await hostedPlan(doc,p,request)).ready,false)
 raw.applyUrl='https://example.org/redirect'
 await assert.rejects(hostedPlan(doc,p,request),/changed/)
})
test('Workday preserves the employer tenant and declines relative dates, foreign links and paths',async()=>{
 const base={title:'Data Analyst',locationsText:'Seattle, WA',externalPath:'/job/Seattle/Analyst_R112',postedOn:'Posted Today',bulletFields:['R112']}
 const rows=await fetchBoard('hpe',async(url,options)=>{
  assert.match(url,/^https:\/\/hpe.wd5.myworkdayjobs.com\/wday\/cxs\/hpe\/jobsathpe\/jobs$/)
  assert.equal(options.method,'POST')
  return Response.json({total:3,jobPostings:[{...base,externalPath:'//bad.com/foo'}, {...base,externalPath:'/job/../x'},base]})
 })
 const jobs=enrich('hpe',rows,Date.now())
 assert.equal(jobs.length,1);assert.ok(rows.partial)
 assert.equal(jobs[0].url,'https://hpe.wd5.myworkdayjobs.com/jobsathpe/job/Seattle/Analyst_R112')
 assert.ok(!eligible(jobs[0]))
})
test('SmartRecruiters accepts public US results from the expected employer only',async()=>{
 const row={id:'744000012345678',name:'Data Analyst',company:{identifier:'ServiceNow'},visibility:'PUBLIC',location:{country:'us',city:'Seattle'},releasedDate:new Date(Date.now()-3000).toISOString()}
 const reader=async()=>Response.json({totalFound:2,content:[row,{...row,id:'98765',visibility:'PRIVATE'}]})
 const jobs=enrich('servicenow',await fetchBoard('servicenow',reader),Date.now())
 assert.equal(jobs.length,1);assert.ok(eligible(jobs[0]))
 row.company.identifier='other';await assert.rejects(fetchBoard('servicenow',reader))
})
test('One success per row even after receipt and archival. Uncertain outcomes remain reserved.',()=>{
 const t=Date.now(),r={channel:'ashby',stage:'submitted',mode:'schedule',dispatchAt:t}
 const rows=[r,{...r,status:'closed',receiptAt:t},{...r,stage:'uncertain'},{status:'review'},{status:'reported'},{...r,channel:'sandbox'},{...r,dispatchAt:t-DAY}]
 assert.deepEqual(totals(rows,t),{site:3,email:1,review:0,saved:1,uncertain:1,success:3,today:2,held:1,processing:0})
})
test('Ashby re-reads related analytical responsibilities, never trusts a saved match',async()=>{
 const k=key('ashby'),url='https://jobs.ashbyhq.com/'+upstreamSlug(k)+'/'+id
 const j={job:k+':'+id,company:sources[k],title:'BI Analyst',location:'Seattle',url,evidence:'SQL + dashboards'}
 const raw={id,jobUrl:url,applyUrl:url+'/application',title:j.title,location:j.location,isListed:true,descriptionPlain:'Use SQL to develop dashboards.'}
 const req=async()=>Response.json({jobs:[raw]})
 const opt={...p,filters:{analystDuties:true}}
 assert.equal((await hostedPlan(j,opt,req)).ready,true)
 raw.descriptionPlain='Support customers by phone.'
 await assert.rejects(hostedPlan(j,opt,req),/changed/)
})

for(const kind of ['ashby','lever'])test(kind+' rechecks entry and specialty duties even when the title contains Data Analyst',async()=>{
 const k=key(kind),ash=kind==='ashby'
 const url='https://jobs.'+(ash?'ashbyhq.com/':'lever.co/')+upstreamSlug(k)+'/'+id
 const opt={...p,filters:{analystDuties:true}}
 for(const title of ['Analyst I - REMOTE','Product Data Analyst','Data Analyst – Product','People Data Analyst']){
  const raw={id,jobUrl:url,hostedUrl:url,applyUrl:url+(ash?'/application':'/apply'),title,text:title,location:'Seattle',categories:{location:'Seattle'},isListed:true,descriptionPlain:'Use SQL to analyze data and build dashboards.',publishedAt:new Date(Date.now()-60000).toISOString()}
  const job={job:k+':'+id,company:sources[k],title,location:'Seattle',url,evidence:'SQL + analysis'}
  const req=async()=>Response.json(ash?{jobs:[raw]}:raw)
  assert.equal((await hostedPlan(job,opt,req)).ready,true)
  raw.descriptionPlain+=' Visa sponsorship is not available.'
  assert.equal((await hostedPlan(job,opt,req)).ready,false)
  for(const desc of ['Schedule appointments.','You will not build dashboards or analyze data using SQL.','Tableau and SQL.']){
   raw.descriptionPlain=desc
   await assert.rejects(hostedPlan(job,opt,req),/changed/)
  }
 }
})
