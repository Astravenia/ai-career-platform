import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {makePlan} from '../src/forms.mjs'
import {hash,one,exec,record,newMatch} from '../src/queue.mjs'
import {dispatch,disable,handleApply,supported} from '../src/dispatch.mjs'
import {associate,seal,open,startGoogle,finishGoogle,origin} from '../src/google.mjs'
const p={first:'Alex',last:'Tester',name:'Alex Tester',email:'tester@example.org',level:'graduate',phone:'2065550123',remote:'any',city:'',work:'yes',sponsor:'yes',daily:1,roles:['Data Analyst']}
const job={id:'a',job:'cloudflare:123456',company:'Cloudflare',title:'Data Analyst',location:'Seattle',url:'https://job-boards.greenhouse.io/cloudflare/jobs/123456',score:82,pdf:'v'}
const question=(name,label,type='input_text')=>({fields:[{name,type}],label,required:true})
const doc={id:123456,title:job.title,location:{name:job.location},questions:[question('first_name','First Name'),question('last_name','Last Name'),question('email','Email'),question('phone','Phone'),question('resume','Resume/CV','input_file')]}
function memoryDB(){
 const d=new DatabaseSync(':memory:');d.exec(readFileSync('schema.sql','utf8'))
 const db={prepare(q){const stmt=d.prepare(q);return {bind(...v){return {run:()=>({meta:stmt.run(...v)}),first:async()=>stmt.get(...v),all:async()=>({results:stmt.all(...v)})}}}},async batch(stmts){d.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(s.run());d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}}
 return db
}
async function setup(db=memoryDB()){
 const env={DB:db,BROWSER:{},MAIL_KEY:'32'.repeat(32),GOOGLE_ID:'test',BETA_USERS:await hash(p.email)}
 const a={id:'user',prefs:JSON.stringify(p),revision:1,enabled:1,current_pdf:'v'}
 await exec(db,"INSERT INTO accounts(id,login_hash,created,prefs,current_pdf,revision,enabled) VALUES('user','x',0,?,'v',1,1)",a.prefs)
 await exec(db,"INSERT INTO identity VALUES('user',?)",p.email)
 await exec(db,"INSERT INTO mailbox(uid,email,secret,connected) VALUES('user',?,'xx',0)",p.email)
 const pdf=new Uint8Array([1,2,3])
 await exec(db,"INSERT INTO pdfs VALUES('v','user','Example.pdf',?,?,0,'[]')",await hash(pdf),pdf)
 const allow=async()=>{
  await handleApply(env,a,{accept:true,scope:'all-supported',revision:a.revision,filters:{excluded:[],priority:[],limit:1},companies:supported},'/api/permit')
  a.revision++
 }
 const add=async (id='a',jid=job.job)=>{
  const now=Date.now(),title=id==='a'?job.title:job.title+' '+id
  await exec(db,'INSERT INTO jobs VALUES(?,?,?,?,?,?)',jid,job.company,title,job.location,job.url,now)
  await exec(db,'INSERT INTO posting_meta VALUES(?,?,?,?,?,?,?,?,?,?)',jid,job.company,jid,null,'opening '+jid,now-60000,null,now,now,1)
  return record(db,a,{...job,title,id:jid},'review','greenhouse',newMatch,null,id).run()
 }
 const get=async(id='a')=>(await one(db,'SELECT status FROM applications WHERE id=?',id)).status
 return {env,db,a,add,get,allow}
}
async function optionalLocalD1(context){
 let database
 if(process.env.DESK_REFILL_D1==='1'){
  const {getPlatformProxy}=await import('wrangler')
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'refill-'))
  context.after(()=>rmSync(dir,{recursive:true,force:true}))
  const configPath=join(dir,'wrangler.json')
  writeFileSync(configPath,JSON.stringify({name:'refill-fixture',compatibility_date:'2026-01-01',d1_databases:[{binding:'DB',database_name:'fixture',database_id:'fixture'}]}))
  const proxy=await getPlatformProxy({configPath,persist:false})
  context.after(()=>proxy.dispose())
  database=proxy.env.DB
  const schema=readFileSync('schema.sql','utf8').replace(/--[^\n]*/g,'')
  for(const stmt of schema.split(';'))if(stmt.trim())await database.prepare(stmt).run()
 }
 return database
}
import {rank} from '../public/match.mjs'
import {constraints,hostedPlan} from '../src/hosted.mjs'
import {processAccount,all,matches} from '../src/queue.mjs'
import {storeBoard} from '../src/postings.mjs'
import {enrichRecent} from '../src/supply.mjs'
import {policy,permitted} from '../public/policy.mjs'
import {DAY} from '../public/freshness.mjs'
import {provider,upstreamSlug,sources} from '../public/catalog.mjs'
const rules={limit:2,priority:[],excluded:[],dataTrack:true,allowUndated:true}
const track={...p,filters:rules}
const grant=(env,a,filters=rules)=>handleApply(env,a,{accept:true,revision:a.revision,filters,companies:permitted(policy(filters)),scope:'all-supported'},'/api/permit')
const post=(id,ms,title='Data Analyst '+id)=>({id,title,first_published:ms==null?null:new Date(Date.now()-ms).toISOString(),location:{name:'Seattle'},internal_job_id:id})
test('One data selection expands the core roles, requires duties for specialties and keeps profile answers unchanged',()=>{
 const hit=(title,evidence='')=>rank({...job,title,evidence},track)
 for(const t of ['Data Analyst','Data Scientist','Business Analyst','Data Scientist (2-4 years experience)'])assert.equal(hit(t)?.caution,'',t)
 assert.equal(rank({...job,title:'Data Scientist'},p),null)
 for(const t of ['Operation Analyst','Operations Analyst','Product Analyst','BI Analyst','Operations Data Analyst']){
  assert.equal(hit(t),null,t)
  assert.equal(hit(t,'SQL + analysis')?.dutyMatch,true,t)
 }
 assert.equal(hit('Senior Data Scientist'),null)
 assert.equal(hit('Data Scientist (3-5 years experience)').caution,'Experience requirement')
 assert.equal(hit('Data Scientist (0-3 years experience)').caution,'')
 for(const text of ['We analyze data.','2+ years of professional experience','0–3 years of experience','1 to 4 years of experience','2–5 years in data science'])assert.deepEqual(constraints(track,text,'Data Scientist'),[])
 for(const text of ['3+ years of professional experience','2 years in analytics. Also required 4 years of industry experience','No visa sponsorship',"We don't sponsor applicants",'We cannot sponsor applicants','We do not provide sponsorship.'])assert.ok(constraints(track,text,'Data Analyst').length,text)
 assert.ok(constraints(p,'2 years of experience','Data Scientist').length)
 assert.ok(constraints(track,'2 years of experience','Software Engineer').length)
 assert.equal(track.sponsor,'yes')
 assert.throws(()=>policy({...rules,dataTrack:false}))
})
test('Existing permits require specific opt-in, preserve the exact scope and never auto-renew',async()=>{
 const {env,a,db}=await setup()
 await grant(env,a,{...rules,dataTrack:false,allowUndated:false})
 const before=await one(db,'SELECT * FROM permits')
 const user=await one(db,'SELECT * FROM accounts')
 const b={scope:'data-track',accept:true,allowUndated:true,revision:user.revision,since:before.since,expires:before.expires}
 const change=body=>handleApply(env,user,body,'/api/analyst-duties')
 for(const x of [{accept:false},{expires:b.expires+1},{revision:1},{allowUndated:1}])await assert.rejects(change({...b,...x}))
 await change(b)
 const after=await one(db,'SELECT * FROM permits')
 assert.deepEqual({...after},{...before,revision:before.revision+1})
 const prefs=JSON.parse((await one(db,'SELECT prefs FROM accounts')).prefs)
 assert.deepEqual(prefs.roles,p.roles)
 assert.equal(prefs.filters.allowUndated,true)
 await assert.rejects(change(b))
})
test('A live D1 queue uses 24h then 7d, frees rejected slots and permits only a verified missing date last',async t=>{
 const {env,a,db}=await setup(await optionalLocalD1(t))
 await grant(env,a)
 await storeBoard(db,'cloudflare',[post(701,null),post(702,6*DAY),post(703,60000),post(704,7*DAY),post(705,null)])
 await exec(db,"UPDATE posting_meta SET first_seen=? WHERE id='cloudflare:705'",Date.now()-8*DAY)
 const plan=()=>processAccount(db,a.id,'scheduled')
 await plan()
 const ids=async()=> (await all(db,'SELECT job FROM applications ORDER BY job')).map(x=>x.job)
 assert.deepEqual(await ids(),['cloudflare:702','cloudflare:703'])
 const attempts=[],sends=[]
 const prepare=async j=>{
  attempts.push(j.job)
  if(j.job==='cloudflare:703')throw Error('verification')
  const unknown=j.job==='cloudflare:701'
  return {ready:true,manual:[],fields:[],source:{first_published:unknown?null:new Date(Date.now()-6*DAY).toISOString(),undated:unknown}}
 }
 const submit=async(env,f,title,bytes,guard,commit)=>{assert.ok(await guard());assert.ok(await commit());sends.push(title);return 'submitted'}
 const run=()=>dispatch(env,{prepare,submit})
 await run();await plan()
 assert.deepEqual(await ids(),['cloudflare:701','cloudflare:702','cloudflare:703'])
 await run();await run();await plan();await run()
 assert.deepEqual(attempts,['cloudflare:703','cloudflare:702','cloudflare:701'])
 assert.deepEqual(sends,['Data Analyst 702','Data Analyst 701'])
 assert.equal((await one(db,"SELECT count(*) n FROM applications WHERE status='review'")).n,1)
 assert.equal((await one(db,"SELECT count(*) n FROM receipts")).n,0)
})
test('Undated fallback cannot rescue a known stale date, a missing proof, a corrupt date, or a title without duties',async()=>{
 for(const [code,proof] of [['absent',{first_published:null}],['invalid',{first_published:'unknown',undated:true}],['stale',{first_published:new Date(Date.now()-8*DAY).toISOString()}],['lost',{first_published:null,undated:true}],['revoked',{first_published:null,undated:true}]]){
  const {env,a,db}=await setup()
  await grant(env,a)
  await storeBoard(db,'cloudflare',[post(800,null),post(801,null,'Operations Analyst')])
  await processAccount(db,a.id,'scheduled')
  assert.equal((await one(db,'SELECT count(*) n FROM applications')).n,1)
  if(code==='lost')await exec(db,'UPDATE posting_meta SET published=?',Date.now()-8*DAY)
  if(code==='revoked')await disable(db,a.id,true)
  let sent=false
  await dispatch(env,{prepare:async()=>({ready:true,source:proof}),submit:async()=>{sent=true}})
  assert.equal(sent,false,code)
 }
})
test('Missing dates stay distinct from verified postings even with shared evidence and user opt-out',async()=>{
 const {db,a,env}=await setup()
 await grant(env,a)
 await storeBoard(db,'cloudflare',[post(904,null,'Operations Analyst')])
 await enrichRecent(db,Date.now(),async()=> 'Analyze sales data with SQL. Required 2 years of experience.')
 const get=filters=>matches(db,{...a,prefs:JSON.stringify({...p,filters})})
 const [j]=await get(rules)
 assert.ok(j.fallback&&j.dutyMatch&&!j.timely&&!j.published)
 assert.equal((await get({...rules,allowUndated:false}))[0].fallback,false)
 assert.equal((await get({...rules,dataTrack:false,allowUndated:false})).length,0)
})
test('Lever distinguishes a live undated page from a failed read or expired posting',async()=>{
 const k=Object.keys(sources).find(k=>provider(k)==='lever'&&supported.includes(sources[k]))
 const id='10000000-0000-4000-b000-000000000000',url='https://jobs.lever.co/'+upstreamSlug(k)+'/'+id
 const j={job:k+':'+id,location:'Seattle · United States',title:'Data Analyst',url,company:sources[k]}
 const raw={id,text:j.title,hostedUrl:url,applyUrl:url+'/apply',categories:{location:'Seattle'},country:'US',descriptionPlain:'Analyze data.'}
 const read=async(extra,status=200)=>{
  const html='<meta property="og:url" content="'+url+'"><a href="'+url+'/apply">Apply</a><script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting','@context':'https://schema.org',title:j.title,...extra})+'</script>'
  const form=await hostedPlan(j,track,async u=>u===url?new Response(html,{status,headers:{'Content-Type':'text/html'}}):Response.json(raw))
  return form.source.undated
 }
 assert.equal(await read({}),true)
 for(const x of [{title:'Other role'},{datePosted:'bad'},{validThrough:'2020-01-01'}])assert.equal(await read(x),false)
 assert.equal(await read({},403),false)
})
