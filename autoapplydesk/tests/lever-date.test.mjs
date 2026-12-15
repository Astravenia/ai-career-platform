import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sources,provider,upstreamSlug,compatibleCompanies} from '../public/catalog.mjs'
import {DAY,eligible,sourceDate,dateLabel} from '../public/freshness.mjs'
import {publicationFromHTML,verifyLeverDate} from '../src/lever-date.mjs'
import {fetchBoard} from '../src/feeds.mjs'
import {hostedPlan} from '../src/hosted.mjs'
import {enrich} from '../src/postings.mjs'

const k=Object.keys(sources).find(b=>provider(b)==='lever'&&compatibleCompanies.includes(sources[b]))
function row(n){
 const id='01000000-0000-4000-b000-'+String(n).padStart(12,'0')
 const hostedUrl='https://jobs.lever.co/'+upstreamSlug(k)+'/'+id
 return {id,hostedUrl,applyUrl:hostedUrl+'/apply',text:'Data Analyst',country:'US',categories:{location:'Seattle'},createdAt:Date.now()-n*1000,descriptionPlain:'Analyze data with SQL.'}
}
const first=row(1),u=first.hostedUrl,title=first.text
const markup=(url,day,extra={})=>'<meta property="og:url" content="'+url+'" /><a href="'+url+'/apply">Apply</a><script type="application/ld+json">'+JSON.stringify({'@context':'http://schema.org','@type':'JobPosting',title,datePosted:day,...extra})+'</script>'
const html=body=>new Response(body,{headers:{'content-type':'text/html; charset=UTF-8'}})
const now=Date.parse('2026-12-15T08:00:00Z')
test('Lever date-only conservatively expires at the earliest worldwide seven-day cutoff',()=>{
 const get=day=>publicationFromHTML(markup(u,day),u,title,now)
 const posted=sourceDate(get('2026-12-09'),now)
 assert.equal(posted,Date.parse('2026-12-08T10:00:00Z'))
 const job={url:u,dated:1,published:posted}
 assert.equal(eligible(job,posted+7*DAY-1),true)
 assert.equal(eligible(job,posted+7*DAY),false)
 assert.equal(dateLabel(job,now),'Verified within 7 days')
 for(const day of ['2026-12-16','2026-12-15T10:00:00Z','2026-02-30','yesterday',null,now])assert.equal(get(day),null)
 assert.equal(get('2026-12-15T07:12:03Z'),'2026-12-15T07:12:03Z')
})
test('Lever rejects cross-opening links, conflicting documents and missing publication data',async()=>{
 const good=markup(u,'2026-12-14')
 for(const extra of [{title:'Another role'},{'@type':'Article'},{url:row(2).hostedUrl},{datePosted:undefined,dateModified:'2026-12-15'}]){
  assert.equal(publicationFromHTML(markup(u,'2026-12-14',extra),u,title,now),null)
 }
 for(const invalid of [good+good,good.replace(u,row(2).hostedUrl),good.replace('/apply','/other'),good.replace('JobPosting','')]){
  assert.equal(publicationFromHTML(invalid,u,title,now),null)
 }
 let count=0
 for(const change of [{hostedUrl:'https://example.org'},{applyUrl:u+'/apply?q=1'},{id:row(2).id}]){
  assert.equal(await verifyLeverDate(k,{...first,...change},async()=>{count++;return html(good)},now),null)
 }
 assert.equal(count,0)
 for(const response of [html('x'.repeat(1200001)+good),Response.redirect(u),new Response(good),new Response(null,{status:429})]){
  assert.equal(await verifyLeverDate(k,first,async()=>response,now),null)
 }
})
test('Two detail reads maximum per Lever board, no guessed dates and no lost rows on failure',async()=>{
 const rows=Array.from({length:5},(_,i)=>row(i+1)).reverse()
 const oldest=rows[0]
 oldest.text='Software Engineer'
 oldest.createdAt=Date.now()-12*DAY
 const visited=[]
 const jobs=await fetchBoard(k,async(url,opts)=>{
  assert.equal(opts.redirect,'manual')
  if(url.startsWith('https://api.lever.co/'))return Response.json(rows)
  visited.push(url)
  if(url!==u)throw Error('timeout')
  return html(markup(url,'2026-12-14'))
 })
 assert.equal(jobs.total,5)
 assert.equal(jobs.length,5)
 assert.deepEqual(visited,[u,row(2).hostedUrl])
 assert.equal(enrich(k,jobs,now).filter(j=>j.dated).length,1)
 assert.ok(!jobs.some(x=>x.publicUrl!==u&&x.first_published))
})
test('Hosted preflight rechecks the exact Lever page, cannot reuse a vanished date',async()=>{
 const job={job:k+':'+first.id,company:sources[k],title,location:'Seattle · United States',url:u}
 const p={first:'Test',last:'Pilot',phone:'2065550100',email:'test@example.org',roles:['Data Analyst'],level:'graduate',work:'yes',sponsor:'yes'}
 const day=new Date(Date.now()-DAY).toISOString().slice(0,10)
 const run=body=>hostedPlan(job,p,async url=>url===u?html(body):Response.json(first))
 assert.ok(sourceDate((await run(markup(u,day))).source.first_published))
 assert.equal((await run('<html>closed</html>')).source.first_published,null)
})

import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {refresh} from '../src/queue.mjs'
import {leverHistory} from '../src/lever-date.mjs'
import {storeBoard} from '../src/postings.mjs'

function server(t){
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 sql.exec(readFileSync('schema.sql','utf8'))
 const db={
  prepare(q){
   const st=sql.prepare(q)
   return {bind(...params){return {first:async()=>st.get(...params),run:()=>st.run(...params)}}}
  },
  async batch(stmts){
   sql.exec('BEGIN')
   try{for(const st of stmts)st.run();sql.exec('COMMIT')}
   catch(error){sql.exec('ROLLBACK');throw error}
  }
 }
 const data=()=>sql.prepare('SELECT j.id,m.dated,m.published FROM jobs j JOIN posting_meta m ON j.id=m.id ORDER BY j.id').all()
 const logs=[]
 async function scan(rows,when,fail=[]){
  const calls=[]
  const request=async url=>{
   if(url.startsWith('https://api.lever.co/'))return Response.json(rows)
   const match=rows.find(r=>r.hostedUrl===url)
   calls.push(match.id)
   if(fail.includes(match.id))return new Response(null,{status:503})
   return html(markup(url,'2026-12-14',{title:match.text}))
  }
  await refresh(db,k,request,when)
  logs.push(calls)
  return data()
 }
 return {db,scan,logs,sql,data}
}
const hour=3600000
const fixture=n=>({...row(n),createdAt:now-n*1000})
test('Lever history rotates across all unseen openings and never advances posting age',async t=>{
 const {scan,logs,sql,db}=server(t)
 const rows=Array.from({length:5},(_,i)=>fixture(i+1))
 for(const [i,n] of [2,4,5,5].entries()){
  const stored=await scan(rows,now+i*hour)
  assert.equal(stored.filter(x=>x.dated).length,n)
  assert.ok(stored.filter(x=>x.dated).every(x=>x.published===Date.parse('2026-12-13T10:00:00Z')))
 }
 assert.deepEqual(logs.map(x=>x.length),[2,2,1,0])
 assert.equal(new Set(logs.flat()).size,5)
 const cache=sql.prepare("SELECT detail FROM diagnostics WHERE kind='lever-dates'").get()
 for(const hit of JSON.parse(cache.detail))assert.deepEqual(Object.keys(hit).sort(),['checked','date','id','loc','title','url'])
 const late=await scan(rows,now+DAY,rows.map(x=>x.id))
 assert.equal(late.filter(j=>j.dated).length,3)
 assert.ok(!late[0].dated&&!late[1].dated)
 assert.equal(logs[4].length,2)
 const {inventory}=await import('../src/inventory.mjs')
 assert.equal(sql.prepare('SELECT count(published) n FROM posting_meta').get().n,5)
 const totals=await inventory(db,now+DAY)
 assert.equal(totals.dated,3)
 assert.equal(totals.weekEmployers,1)
 assert.equal(totals.smallBoardWeekEmployers,1)
})
test('A failed page cannot monopolize the budget or create a date',async t=>{
 const {scan,logs}=server(t),rows=[1,2,3,4].map(fixture)
 await scan(rows,now,[rows[0].id,rows[1].id])
 const second=await scan(rows,now+hour)
 assert.deepEqual(logs[1],rows.slice(2).map(x=>x.id))
 assert.equal(second.filter(j=>j.dated).length,2)
 const third=await scan(rows,now+hour+1)
 assert.equal(third.filter(j=>j.dated).length,4)
 assert.equal((await scan(rows,now+2*hour)).length,4)
 assert.equal(logs[3].length,0)
})
test('Withdrawal, title or location change and corrupt metadata all force verification',async t=>{
 const {scan,logs,sql}=server(t)
 const r=fixture(1)
 await scan([r],now)
 await scan([r],now+1)
 const changed={...r,text:'Software Engineer'}
 await scan([changed],now+2)
 const moved={...changed,categories:{location:'Boston'}}
 await scan([moved],now+3)
 await scan([],now+4)
 await scan([moved],now+5)
 sql.exec("UPDATE diagnostics SET detail='not-json' WHERE kind='lever-dates'")
 const failed=await scan([moved],now+6,[r.id])
 assert.deepEqual(logs.map(x=>x.length),[1,0,1,1,0,1,1])
 assert.equal(failed[0].dated,0)
})
test('Late snapshots and incomplete Lever pages cannot replace newer evidence',async t=>{
 const {db,scan,data}=server(t)
 const a=fixture(1),b=fixture(2)
 const late=await fetchBoard(k,async url=>url===a.hostedUrl?html(markup(url,'2026-12-14')):Response.json([a]),[],now)
 await scan([b],now+hour)
 await storeBoard(db,k,late,now,late.total)
 assert.deepEqual((await leverHistory(db,k,now+hour)).map(x=>x.id),[b.id])
 assert.deepEqual(data().map(x=>x.id),[k+':'+b.id])
 await assert.rejects(refresh(db,k,async()=>Response.json([b,b]),now+2*hour),/Incomplete/)
 assert.deepEqual((await leverHistory(db,k,now+2*hour)).map(x=>x.id),[b.id])
})

test('Lever accepts an escaped ampersand only for the same title and rejects expired or malformed closing dates',()=>{
 const read=(until,t='Data & Analytics')=>publicationFromHTML(markup(u,'2026-12-14',{title:'Data &amp; Analytics',validThrough:until}),u,t,now)
 assert.ok(read('2026-12-20'))
 assert.ok(read('2026-12-15T08:00:01Z'))
 for(const end of ['2026-12-15T08:00:00Z','2026-12-15','2026-12-10','2027-02-29','invalid',123])assert.equal(read(end),null)
 assert.equal(read('2026-12-20','Data Analytics'),null)
})

import {rank} from '../public/match.mjs'
test('A fresh posting with a title-only tenure requirement remains visible but cannot auto-submit for graduates',async()=>{
 const p={first:'Test',last:'Applicant',phone:'5550100',email:'test@example.org',roles:['Data Scientist'],level:'graduate',work:'yes',sponsor:'no'}
 const title='Data Scientist (3-5 years experience) - Marketing Analytics'
 const job={job:k+':'+first.id,company:sources[k],title,location:'Seattle · United States',url:u}
 const run=(text,prefs=p)=>hostedPlan({...job,title:text},prefs,async()=>Response.json({...first,text,publishedAt:new Date(Date.now()-10000).toISOString()}))
 assert.equal(rank(job,p).caution,'Experience requirement')
 assert.equal((await run(title)).ready,false)
 assert.equal((await run(title,{...p,level:'experienced'})).ready,true)
 for(const label of ['0–3 years experience','1 to 3 yrs of experience','3 years experience preferred','up to 3 years experience']){
  const name='Data Scientist ('+label+')'
  assert.equal(rank({...job,title:name},p).caution,'')
  assert.equal((await run(name)).ready,true)
 }
})

test('Lever skips only verified ages outside discovery and never extends the seven-day cache clock',async()=>{
 const r=fixture(1)
 const run=async (date,at,change={})=>{
  const history=[{id:r.id,url:u,title:r.text,loc:'Seattle · United States',checked:now,date,...change}]
  let calls=0
  const items=await fetchBoard(k,async url=>{
   if(url.startsWith('https://api.lever.co/'))return Response.json([r])
   calls++
   return new Response(null,{status:503})
  },history,at)
  assert.equal(items[0].first_published,null)
  return calls
 }
 const iso=t=>new Date(t).toISOString()
 const at=now+DAY,cutoff=iso(at-30*DAY)
 assert.equal(await run(cutoff,at),0)
 assert.equal(await run(iso(at-30*DAY+1),at),1)
 assert.equal(await run(cutoff,now+7*DAY-1),0)
 assert.equal(await run(cutoff,now+7*DAY),1)
 for(const invalid of [null,'bad',iso(now+1)])assert.equal(await run(invalid,at),1)
 for(const change of [{url:row(2).hostedUrl},{title:'Changed'},{loc:'Changed'},{checked:at+1}])assert.equal(await run(cutoff,at,change),1)
})

test('Lever orders unseen detail reads by day, week and discovery window without dating from creation',async()=>{
 const rows=[1,2,3,4,5,6].map(fixture)
 const ages=[30*DAY,7*DAY,DAY,DAY-1,7*DAY-1,30*DAY-1]
 for(const [i,r] of rows.entries()){
  r.createdAt=now-ages[i]
  if(i>=3)r.text='Senior Software Engineer'
 }
 let history=[]
 const calls=[]
 const request=async url=>{
  if(url.startsWith('https://api.'))return Response.json(rows)
  calls.push(rows.findIndex(r=>r.hostedUrl===url))
  return new Response(null,{status:503})
 }
 for(let i=0;i<3;i++){
  const items=await fetchBoard(k,request,history,now)
  assert.equal(items.length,6)
  assert.ok(items.every(j=>j.first_published===null))
  history=items.leverHistory
 }
 assert.deepEqual(calls,[3,2,4,1,5,0])
})

test('Lever rejects invalid creation hints and keeps title priority within the same age band',async()=>{
 const rows=[1,2,3,4,5,6].map(fixture)
 const hints=[now+1,String(now),NaN,now-10*DAY,now-11*DAY,now-9*DAY]
 rows.forEach((r,i)=>{r.createdAt=hints[i]})
 rows[3].text='Software Engineer'
 rows[5].text='Senior Data Analyst'
 const calls=[]
 const request=async url=>{
  if(url.startsWith('https://api.'))return Response.json(rows)
  const i=rows.findIndex(r=>r.hostedUrl===url)
  calls.push(i)
  return html(markup(url,'2026-09-10',{title:rows[i].text}))
 }
 const items=await fetchBoard(k,request,[],now)
 assert.deepEqual(calls,[4,3])
 const jobs=enrich(k,items,now)
 assert.equal(jobs.filter(j=>j.dated).length,2)
 assert.ok(jobs.every(j=>!eligible(j,now)))
})
