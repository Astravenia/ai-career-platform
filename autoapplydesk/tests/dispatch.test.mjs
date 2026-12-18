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
test('Only confirmed data fills supported live fields',()=>{
 const f=makePlan(job,p,doc)
 assert.ok(f.ready);assert.equal(f.fields[0].value,p.first)
 assert.throws(()=>makePlan(job,p,{...doc,id:777}))
 assert.throws(()=>makePlan({...job,job:'evil:123456'},p,doc))
 const custom=q=>makePlan(job,p,{...doc,questions:doc.questions.concat(q)})
 assert.ok(!custom(question('question_1','I agree to terms')).ready)
 assert.ok(!custom(question('question_2','Why this role?')).ready)
 assert.ok(!makePlan(job,p,{...doc,content:'We cannot sponsor visas'}).ready)
})
const prepare=async()=>makePlan(job,p,doc)
test('Concurrent runs only commit one attempt and respect daily cap',async()=>{
 const {env,allow,add,get}=await setup();await allow();await add();await add('b','cloudflare:123457')
 let count=0
 const submit=async(env,f,title,bytes,guard,commit)=>{assert.ok(await guard());assert.ok(await commit());count++;return 'submitted'}
 await Promise.all([dispatch(env,{prepare,submit}),dispatch(env,{prepare,submit})])
 await dispatch(env,{prepare,submit});assert.equal(count,1)
 assert.deepEqual([await get(),await get('b')].sort(),['review','submitted'])
})
test('A lost response is never retried and is never marked successful',async()=>{
 const {env,allow,add,get}=await setup();await allow();await add()
 let count=0
 const submit=async(env,f,title,bytes,guard,commit)=>{assert.ok(await commit());count++;throw Error('network')}
 for(let i=0;i<2;i++)await dispatch(env,{prepare,submit})
 assert.equal(count,1);assert.equal(await get(),'uncertain')
})
test('Pausing while filling invalidates commit',async()=>{
 const {env,db,allow,add,get}=await setup();await allow();await add()
 let stopped=false
 await dispatch(env,{prepare,submit:async(e,f,t,bytes,g,c)=>{await disable(db,'user');stopped=!await c();return 'submitted'}})
 assert.ok(stopped);assert.equal(await get(),'review')
})
test('No permission, stale resume or prior recommendations never submit',async()=>{
 const {env,db,allow,add,get}=await setup();await add()
 let count=0;const adapters={prepare,submit:async()=>count++}
 await dispatch(env,adapters)
 await exec(db,'UPDATE applications SET created=0')
 await allow();await dispatch(env,adapters)
 await add('b','cloudflare:123457');await exec(db,'UPDATE accounts SET revision=revision+1')
 await dispatch(env,adapters);assert.equal(count,0);assert.equal(await get(),'review')
})
test('Google credentials are user-bound and state is single-use',async()=>{
 const {env}=await setup();const t=await seal(env,'user','fake-refresh')
 assert.equal(await open(env,'user',t),'fake-refresh');await assert.rejects(open(env,'other',t))
 const {state,url}=await startGoogle(env)
 assert.equal(new URL(url).searchParams.get('scope'),'openid email')
 const redirect=new URL(origin+'/api/callback?state='+state)
 assert.equal((await finishGoogle(env,redirect,'wrong','s')).error,'state')
 assert.equal((await finishGoogle(env,redirect,state,'s')).error,'cancelled')
 assert.equal((await finishGoogle(env,redirect,state,'s')).error,'state')
})
test('Mailbox evidence requires matching sender, unique role and time',()=>{
 const row={...job,sent:Date.now()}
 const msg={internalDate:String(Date.now()),payload:{headers:[{name:'Subject',value:'Application received: Data Analyst'},{name:'From',value:'jobs@cloudflare.com'},{name:'Authentication-Results',value:'mx.google.com; dmarc=pass'}]}}
 assert.equal(associate(msg,[row]),row);assert.equal(associate(msg,[row,row]),null)
 msg.payload.headers[1].value='jobs@evil.org';assert.equal(associate(msg,[row]),null)
})
test('Do not infer location or consent from a resume or job location',()=>{
 const q=question('question_201','Are you currently located in the US?','multi_value_single_select')
 q.fields[0].values=[{label:'Yes'},{label:'No'}]
 const withLocation={...doc,questions:[...doc.questions,q]}
 assert.equal(makePlan(job,p,withLocation).ready,false)
 const filled=makePlan(job,{...p,locatedUS:'no'},withLocation)
 assert.equal(filled.fields.at(-1).value,'No')
 const d=makePlan(job,p,{...doc,demographic_questions:{questions:[{label:'Gender',required:true}]}})
 assert.ok(!d.ready&&d.manual[0].includes('Gender'))
})
test('Review, authorize and queue only the exact form once, then cancel it',async t=>{
 const {env,add,a,get,db}=await setup()
 await add()
 const q=question('question_908','Are you open to relocation?','multi_value_single_select')
 q.fields[0].values=[{label:'Yes'},{label:'No'}]
 const form={...doc,absolute_url:job.url,content:'Data reporting',questions:doc.questions.concat(q)}
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  assert.equal(opts.method||'GET','GET')
  assert.equal(url,'https://boards-api.greenhouse.io/v1/boards/cloudflare/jobs/123456?questions=true')
  return Response.json(form)
 })
 const b={id:'a',revision:1}
 const prepared=await handleApply(env,a,b,'/api/prepare')
 assert.equal(prepared.ready,false)
 Object.assign(b,{signature:prepared.signature,answers:{question_908:'No'}})
 const queue=()=>handleApply(env,a,b,'/api/queue')
 await assert.rejects(queue)
 b.accept=true
 form.content='New requirements'
 await assert.rejects(queue)
 form.content='Data reporting'
 await queue()
 assert.equal(await get(),'queued')
 await assert.rejects(queue)
 await handleApply(env,a,{},'/api/pause')
 assert.equal(await get(),'review')
 assert.equal((await one(db,'SELECT count(*) n FROM dispatches')).n,0)
})
test('Saving for manual review never opts a job into an active permit',async()=>{
 const {env,db,allow,add,get}=await setup()
 await allow();await add()
 for(const detail of ['Saved for manual review. No application sent.','Permission paused before submission.']){
  await exec(db,'UPDATE applications SET detail=? WHERE id=?',detail,'a')
  let attempted=false
  await dispatch(env,{prepare:async()=>{attempted=true;throw Error('unexpected')}})
  assert.equal(attempted,false)
  assert.equal(await get(),'review')
  assert.equal((await one(db,'SELECT COUNT(*) n FROM dispatches')).n,0)
 }
})
import {policy,permitted} from '../public/policy.mjs'
import {shortlist} from '../public/match.mjs'
import {processAccount} from '../src/queue.mjs'
const rules={limit:2,priority:[],excluded:[]}
async function activate(env,a,filters=rules,extra={}){
 return handleApply(env,a,{scope:'all-supported',accept:true,revision:a.revision,filters,companies:permitted(policy(filters)),...extra},'/api/permit')
}
test('Default scope covers all compatible boards, requires explicit consent and pins the reviewed list',async()=>{
 const {env,a,db}=await setup()
 await assert.rejects(activate(env,a,rules,{accept:false}))
 await assert.rejects(activate(env,a,rules,{companies:[]}))
 await assert.rejects(activate(env,a,{...rules,excluded:[...supported]}))
 await assert.rejects(handleApply(env,a,{revision:1,companies:['Reddit'],accept:true},'/api/permit'))
 await exec(db,'UPDATE accounts SET enabled=0')
 await activate(env,a)
 const row=await one(db,'SELECT * FROM permits')
 assert.deepEqual(JSON.parse(row.companies),supported)
 assert.equal(row.limit_n,2)
 assert.equal((await one(db,'SELECT enabled FROM accounts')).enabled,1)
 await assert.rejects(activate(env,a))
 await handleApply(env,a,{},'/api/pause')
 assert.equal((await one(db,'SELECT count(*) n FROM permits')).n,0)
 assert.equal((await one(db,'SELECT enabled FROM accounts')).enabled,1)
 await assert.rejects(activate(env,a))
})
test('Exclusions override priority. Normalize case, spacing and duplicates, reject invalid caps',()=>{
 const filters=policy({limit:3,excluded:['  scaleai','Scale AI',' REDDIT '],priority:['Scale AI','discord','Microsoft']})
 assert.deepEqual(filters,{limit:3,priority:['Discord','Microsoft'],excluded:['Scale AI','Reddit']})
 for(const limit of [0,21,-1,0.5,'1',null])assert.throws(()=>policy({...rules,limit}))
 const roles=shortlist(['Cloudflare','Discord','Reddit','Scale AI','Stripe'].map(company=>({...job,company,title:company==='Discord'?'Data Analyst, Z':'Data Analyst, A'})),{...p,filters},[])
 assert.deepEqual(roles.map(j=>j.company),['Discord','Cloudflare','Stripe'])
})
test('Scheduled search honors exclusions, then dispatch prioritizes a lower score with an independent daily cap',async()=>{
 const {env,db,a}=await setup()
 await activate(env,a,{limit:2,excluded:['cloudflare'],priority:['Discord']})
 for(const [id,company] of [['cloudflare:111','Cloudflare'],['discord:222','Discord'],['reddit:333','Reddit'],['figma:444','Figma']])
  await exec(db,'INSERT INTO jobs VALUES(?,?,?,?,?,?)',id,company,'Data Analyst',job.location,'https://example.org/',Date.now())
 await exec(db,"INSERT INTO posting_meta SELECT id,company,id,NULL,id,seen-60000,NULL,seen,seen,1 FROM jobs")
 await processAccount(db,a.id,'scheduled')
 assert.equal((await one(db,'SELECT COUNT(*) n FROM applications')).n,2)
 assert.equal((await one(db,"SELECT COUNT(*) n FROM applications WHERE company='Cloudflare'")).n,0)
 await exec(db,"UPDATE applications SET score=60 WHERE company='Discord'")
 const actions=[]
 const adapters={prepare:async j=>({ready:true,board:j.company}),submit:async(e,f,t,b,g,c)=>{assert.ok(await c());actions.push(f.board);return 'submitted'}}
 for(let i=0;i<3;i++)await dispatch(env,adapters)
 assert.equal(actions[0],'Discord')
 assert.equal(actions.length,2)
})
test('Saving filters alone never enables sending. An excluded job cannot be individually queued.',async()=>{
 const {env,db,a,add}=await setup()
 await add()
 await handleApply(env,a,{revision:1,filters:{...rules,excluded:['Cloudflare']}},'/api/filters')
 assert.equal((await one(db,'SELECT count(*) n FROM permits')).n,0)
 const next=await one(db,'SELECT * FROM accounts')
 await assert.rejects(handleApply(env,next,{id:'a',revision:next.revision},'/api/prepare'),/excluded/)
})
import {storeBoard,enrich,recommendations} from '../src/postings.mjs'
import {matches} from '../src/queue.mjs'
import {DAY,eligible,sourceDate,identity} from '../public/freshness.mjs'
const at=ms=>new Date(Date.now()-ms).toISOString()
const fresh=(id,extra={})=>({id,title:'Data Analyst '+id,location:{name:'Seattle'},internal_job_id:id+5000,requisition_id:'R-'+id,first_published:at(2*DAY),updated_at:at(0),...extra})
test('Freshness windows, UTC offsets and date-only, impossible or future timestamps',async()=>{
 const t=Date.now()
 assert.equal(sourceDate('2026-01-01T20:00:00-04:00',Date.UTC(2026,1)),Date.UTC(2026,0,2))
 for(const s of [at(-DAY),'2023-02-31T00:00:00Z',null,undefined,'2026-01-01',''])assert.equal(sourceDate(s),null)
 assert.ok(eligible({dated:1,published:t-7*DAY+1},t))
 assert.ok(!eligible({dated:1,published:t-7*DAY},t))
 assert.equal(identity({requisition_id:'See Opening ID'}).req,null)
 const {db,a}=await setup()
 await storeBoard(db,'cloudflare',[fresh(100,{first_published:at(31*DAY)}),fresh(101,{first_published:null}),fresh(102,{first_published:at(10*DAY)}),fresh(103,{first_published:at(60*1000)}),fresh(104,{first_published:at(2*DAY)})])
 const hits=await matches(db,a)
 assert.deepEqual(hits.map(j=>j.id),['cloudflare:103','cloudflare:104','cloudflare:102','cloudflare:101'])
 assert.deepEqual(hits.map(j=>j.timely),[true,true,false,false])
})
test('Same opening in two cities, reposts, board refresh, disappearing links and unchanged original date',async()=>{
 const {db,a}=await setup()
 const post=fresh(100,{first_published:at(12*DAY)}),alias=fresh(101,{internal_job_id:post.internal_job_id,location:{name:'Boston'}})
 await storeBoard(db,'cloudflare',[post,alias])
 const roles=await matches(db,a)
 assert.equal(roles.length,1);assert.equal(roles[0].timely,false)
 await storeBoard(db,'cloudflare',[])
 assert.equal((await matches(db,a)).length,0)
 await storeBoard(db,'cloudflare',[{...alias,first_published:at(6000)}])
 assert.equal((await matches(db,a))[0].published,Date.parse(post.first_published))
})
test('Dismissed, previously seen and archived roles follow the user across new links and PDFs',async()=>{
 const {db,a}=await setup()
 await storeBoard(db,'reddit',[fresh(100),fresh(200),fresh(300)])
 for(const id of [100,200])await exec(db,'INSERT INTO recommendation_views VALUES(?,?,?,?)',a.id,'reddit:'+id,Date.now(),+(id===200))
 const archived=(await matches(db,a)).find(j=>j.id==='reddit:300')
 await record(db,a,archived,'closed','greenhouse','Archived').run()
 await exec(db,"INSERT INTO pdfs SELECT 'new',uid,filename,'newsha',body,created,skills FROM pdfs")
 await exec(db,"UPDATE accounts SET current_pdf='new',revision=2")
 await storeBoard(db,'reddit',[fresh(101,{internal_job_id:5100}),fresh(201,{requisition_id:'R-200'}),fresh(301,{internal_job_id:5300})])
 const hits=await matches(db,{...a,current_pdf:'new',revision:2})
 assert.equal(hits.length,1);assert.ok(hits[0].shown)
 await storeBoard(db,'figma',[fresh(100)])
 assert.ok((await matches(db,a)).some(r=>r.id==='figma:100'))
})
test('A concurrent save of another post for the same opening cannot create a second application',async()=>{
 const {db,a}=await setup()
 const docs=[fresh(100),fresh(200,{internal_job_id:5100})]
 await storeBoard(db,'reddit',docs)
 const changes=await db.batch(enrich('reddit',docs,Date.now()).map(j=>record(db,a,{...j,score:90},'review','greenhouse',newMatch)))
 assert.equal(changes.reduce((n,r)=>n+r.meta.changes,0),1)
})
test('Missing, stale, skipped or expired source blocks an automatic click even after approval',async()=>{
 for(const scenario of ['missing','aged','skipped','expired','removed','detailChanged']){
  const {env,db,allow,add,get}=await setup()
  await allow();await add()
  if(scenario==='missing')await exec(db,'UPDATE posting_meta SET published=NULL,dated=0')
  if(scenario==='aged')await exec(db,'UPDATE posting_meta SET published=?',Date.now()-8*DAY)
  if(scenario==='skipped')await exec(db,'INSERT INTO recommendation_views VALUES(?,?,?,1)','user',job.job,Date.now())
  if(scenario==='removed')await exec(db,'DELETE FROM jobs')
  let clicked=false
  await dispatch(env,{prepare:async()=>({ready:true,source:scenario==='detailChanged'?{first_published:at(20*DAY)}:undefined}),submit:async(e,f,t,b,g,c)=>{
   if(scenario==='expired')await exec(db,'UPDATE jobs SET seen=0')
   clicked=await c()
   return 'submitted'
  }})
  assert.equal(clicked,false,scenario)
  assert.equal(await get(),'review',scenario)
 }
})

test('Tied snapshots retire missing roles and late responses cannot reopen them',async()=>{
 const {db,a}=await setup()
 const now=Date.now(),x=fresh(101),y=fresh(102)
 await storeBoard(db,'cloudflare',[x,y],now)
 await storeBoard(db,'cloudflare',[y],now)
 await storeBoard(db,'cloudflare',[x],now-1)
 assert.deepEqual((await matches(db,a)).map(j=>j.id),['cloudflare:102'])
 await storeBoard(db,'cloudflare',[],now)
 assert.equal((await matches(db,a)).length,0)
})
test('Saved Ashby matches keep provider identity and cannot return to recommendations or dispatch',async()=>{
 const {db,a,env}=await setup()
 const now=Date.now()
 const {normalizeFeed}=await import('../src/feeds.mjs')
 const rows=normalizeFeed('openai',[{id:'00000000-0000-4000-a000-000000000001',isListed:true,title:'Data Analyst',location:'Seattle',address:{postalAddress:{addressCountry:'US'}},publishedAt:new Date(now-3600000).toISOString()}])
 await storeBoard(db,'openai',rows,now)
 const [job]=await recommendations(db,a,[],now)
 assert.equal(job.company,'OpenAI')
 await record(db,a,job,'review','ashby',newMatch,null,'saved').run()
 assert.deepEqual(await recommendations(db,a,[],now),[])
 await assert.rejects(handleApply(env,a,{id:'saved',revision:a.revision},'/api/prepare'))
})
test('Initial jobs are idempotent and never override a newer board snapshot',async()=>{
 const {db,a}=await setup()
 const {initializeBoards}=await import('../src/bootstrap.mjs')
 const stamp=Date.now()-60000
 const initial=[['figma',stamp,[['figma:234','Product Analyst','Seattle','https://job-boards.greenhouse.io/figma/jobs/234',null,null,stamp,null]]]]
 await initializeBoards(db,{},Date.now(),initial)
 await initializeBoards(db,{},Date.now(),initial)
 const [hit]=await recommendations(db,a,[],Date.now(),'all')
 assert.equal(hit.title,'Product Analyst')
 assert.ok(hit.related)
 assert.equal((await recommendations(db,a,[])).length,0)
 await storeBoard(db,'figma',[])
 await initializeBoards(db,{},Date.now(),initial)
 assert.equal((await one(db,'SELECT COUNT(*) AS n FROM jobs')).n,0)
})
test('Twenty successful unique sends after ten blocked forms. Repeated searches stop at the same daily cap.',async()=>{
 const {env,db,a}=await setup()
 await activate(env,a,{...rules,limit:20})
 const list=Array.from({length:46},(_,n)=>fresh(500+n,{first_published:at(600000+n*1000)}))
 await storeBoard(db,'cloudflare',[...list,...list.map(x=>({...x,id:x.id+2000,location:{name:'New York'}}))])
 const hits=[]
 const adapters={prepare:async j=>Number(j.title.split(' ').pop())<510?{ready:false,manual:['Missing required answer'],fields:[]}:{ready:true},submit:async(e,f,title,b,g,c)=>{assert.ok(await g());assert.ok(await c());hits.push(title);return 'submitted'}}
 for(let round=0;round<4;round++){
  await processAccount(db,a.id,'scheduled')
  for(let i=0;i<22;i++)await dispatch(env,adapters)
 }
 assert.equal(hits.length,20);assert.equal(new Set(hits).size,20)
 assert.equal((await one(db,"SELECT count(*) n FROM applications WHERE status='review'")).n,10)
 assert.equal((await one(db,"SELECT count(*) n FROM applications WHERE status='submitted'")).n,20)
})
test('Old external application from another ATS blocks the same role across cities, including the SQL insert guard',async()=>{
 const {a,db}=await setup()
 const earlier=Date.now()-400*DAY
 await exec(db,"INSERT INTO applications VALUES('old','user','legacy:123','v','Cloudflare','Data Analyst','New York','https://example.org/',85,'reported','ashby','external',NULL,?,?)",earlier,earlier)
 const rows=[fresh(784,{title:'Data Analyst',location:{name:'Austin, TX'}})]
 await storeBoard(db,'cloudflare',rows)
 assert.equal((await matches(db,a)).length,0)
 const j=enrich('cloudflare',rows,Date.now())[0]
 assert.equal(record(db,a,{...j,score:80},'review','greenhouse',newMatch).run().meta.changes,0)
})
test('Under 24 hours takes precedence, and expired and undated roles can never fill up quota',async()=>{
 const {env,db,a}=await setup()
 await activate(env,a,{...rules,priority:['Reddit'],limit:3})
 await storeBoard(db,'reddit',[fresh(100,{first_published:at(2*DAY)}),fresh(101,{first_published:at(7*DAY)}),fresh(102,{first_published:null})])
 await storeBoard(db,'cloudflare',[fresh(200,{first_published:at(3600000)})])
 const hits=[]
 for(let i=0;i<6;i++){
  await processAccount(db,a.id,'scheduled')
  await dispatch(env,{prepare:async()=>({ready:true}),submit:async(e,f,title,b,g,c)=>{assert.ok(await c());hits.push(title);return 'submitted'}})
 }
 assert.deepEqual(hits,['Data Analyst 200','Data Analyst 100'])
})

import {noticeGroups,confirmGroup} from '../src/notice-inbox.mjs'
import {noticeRules} from '../public/answers.mjs'
import {waitingNotice} from '../public/privacy-options.mjs'
const currentNotice='c'.repeat(64)
const noticeJob=async (j,profile)=>{
 const prompt={...question('question_123[]',noticeRules.cloudflare.prompt,'multi_value_multi_select')}
 prompt.fields[0].values=[{label:'Acknowledge/Confirm',value:222}]
 return makePlan(j,profile,{...doc,id:Number(j.job.split(':')[1]),title:j.title,questions:[...doc.questions,prompt]}, {}, currentNotice)
}
test('A privacy-only hold releases capacity and one scoped confirmation rechecks two jobs under the original cap',async()=>{
 const {db,env,allow,add,get}=await setup(); await allow();await add();await add('b','cloudflare:123457')
 for(let i=0;i<2;i++)assert.equal(await dispatch(env,{prepare:noticeJob}),'review')
 const account=await one(db,'SELECT * FROM accounts')
 assert.deepEqual((await noticeGroups(db,account)).cloudflare.sort(),['a','b'])
 assert.deepEqual(await noticeGroups(db,{...account,id:'different'}),{})
 const payload={accept:true,versions:{cloudflare:currentNotice},revision:account.revision}
 await assert.rejects(confirmGroup(db,account,{...payload,accept:false},async()=>currentNotice))
 await assert.rejects(confirmGroup(db,account,payload,async()=>'d'.repeat(64)))
 assert.equal((await one(db,'SELECT count(*) n FROM applications WHERE detail=?',waitingNotice)).n,2)
 assert.equal((await confirmGroup(db,account,payload,async()=>currentNotice)).count,2)
 assert.deepEqual(await noticeGroups(db,account),{})
 await assert.rejects(confirmGroup(db,account,payload,async()=>currentNotice))
 let sent=0
 const submit=async(env,f,title,file,guard,commit)=>{assert.ok(f.ready&&await guard()&&await commit());sent++;return 'submitted'}
 await dispatch(env,{prepare:noticeJob,submit});await dispatch(env,{prepare:noticeJob,submit})
 assert.equal(sent,1)
 assert.deepEqual([await get(),await get('b')].sort(),['review','submitted'])
})
test('No privacy action can restart an expired, paused, skipped, or manually held application',async()=>{
 const {db,env,allow,add}=await setup();await allow();await add()
 await dispatch(env,{prepare:noticeJob})
 const a=await one(db,'SELECT * FROM accounts')
 assert.equal((await noticeGroups(db,a)).cloudflare.length,1)
 assert.deepEqual(await noticeGroups(db,a,Date.now()+8*86400000),{})
 const b={accept:true,versions:{cloudflare:currentNotice},revision:a.revision}
 await assert.rejects(confirmGroup(db,a,b,async()=>{await disable(db,a.id,true);return currentNotice}))
 assert.deepEqual(await noticeGroups(db,a),{})
 assert.equal((await one(db,"SELECT COUNT(*) n FROM dispatches WHERE stage='queued'")).n,0)
})
import {pendingHandoff,claim} from '../src/candidates.mjs'
test('Candidate Google login verifies the owner session, exact email and beta eligibility without claiming or authorizing',async t=>{
 const {env,db}=await setup()
 const addr='owner.of.draft@example.org'
 const now=Date.now()
 await exec(db,"INSERT INTO sessions VALUES('current','user',?)",now+900000)
 await exec(db,"INSERT INTO accounts(id,login_hash,created) VALUES('draft','unusable',?)",now)
 await exec(db,"INSERT INTO candidate_desks(uid,owner,first,last,email,authorized) VALUES('draft','user','Candidate','Example',?,?)",addr,now)
 let expected='other@example.org'
 t.mock.method(globalThis,'fetch',async url=>{
  if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'test-only'})
  assert.equal(url,'https://openidconnect.googleapis.com/v1/userinfo')
  return Response.json({email:expected,email_verified:true,sub:'sample-subject'})
 })
 async function sign(sid='current'){
  const {url,state}=await startGoogle(env,null,'current',origin,'draft')
  assert.equal(new URL(url).searchParams.get('scope'),'openid email')
  return finishGoogle(env,new URL(origin+'/api/callback?code=sample&state='+state),state,sid)
 }
 assert.equal((await sign('other-session')).error,'state')
 assert.equal((await sign()).error,'candidate')
 expected=addr
 assert.equal((await sign()).error,'beta')
 env.BETA_USERS=await hash(addr)
 const r=await sign()
 assert.ok(r.login&&r.handoff)
 assert.equal(await pendingHandoff(db,'user',r.handoff,now),null)
 assert.equal(await pendingHandoff(db,r.login,r.handoff,now+700000),null)
 assert.equal((await pendingHandoff(db,r.login,r.handoff,now)).email,addr)
 assert.equal((await sign()).error,'state')
 assert.equal((await one(db,"SELECT count(*) n FROM permits")).n,0)
 assert.equal((await one(db,"SELECT count(*) n FROM mailbox WHERE uid=?",r.login)).n,0)
 assert.ok(await one(db,"SELECT uid FROM candidate_desks WHERE uid='draft'"))
 await claim(db,r.login,{code:r.handoff,accept:true},Date.now())
 assert.equal(await pendingHandoff(db,r.login,r.handoff,now),null)
 assert.equal((await one(db,'SELECT enabled FROM accounts WHERE id=?',r.login)).enabled,0)
})

import {drain,preflight} from '../src/dispatch.mjs'
import {access} from '../src/access.mjs'
test('Three isolated scheduling lanes skip a stuck owner, rotate and deduplicate a tick',async()=>{
 const {env,db,a,add,allow}=await setup()
 await allow();await add()
 for(const uid of ['second','third','fourth']){
  await exec(db,'INSERT INTO accounts(id,login_hash,created,prefs,current_pdf,revision,enabled) SELECT ?,?,0,prefs,?,revision,1 FROM accounts WHERE id=?',uid,uid,uid,a.id)
  await exec(db,"INSERT INTO pdfs SELECT ?,?,filename,sha,body,created,skills FROM pdfs WHERE id='v'",uid,uid)
  await exec(db,"INSERT INTO applications SELECT ?,?,job,?,company,title,location,url,score,status,channel,detail,receipt,created,updated FROM applications WHERE id='a'",uid,uid,uid)
  await exec(db,"INSERT INTO mailbox SELECT ?,email,secret,connected,checked,state,total FROM mailbox WHERE uid='user'",uid)
  await exec(db,"INSERT INTO permits SELECT ?,revision,?,companies,since,expires,limit_n FROM permits WHERE uid='user'",uid,uid)
 }
 let busy=0,peak=0
 const owners=[]
 const job=async(e,args)=>{
  busy++;peak=Math.max(busy,peak);owners.push(args.owner)
  try{
   if(args.owner==='fourth')throw Error('simulated')
   return await dispatch(e,{...args,prepare:async()=>({ready:true}),submit:async(e,f,t,b,g,c)=>{assert.ok(await c());return 'submitted'}})
  }finally{busy--}
 }
 await drain(env,job);await drain(env,job)
 assert.equal(new Set(owners).size,4);assert.equal(owners.length,4);assert.ok(peak>1&&peak<=3)
 assert.equal((await one(db,"SELECT COUNT(*) n FROM applications WHERE status='submitted'")).n,3)
})
test('Temporary feed failures recover before any upload. Declarations do not retry',async()=>{
 let count=0
 const calls=async()=>{if(++count<3)throw Error('feed');return 'ok'}
 assert.equal(await preflight(calls,{}, {},{},async()=>{}),'ok');assert.equal(count,3)
 await assert.rejects(preflight(async()=>{count++;throw Error('declaration')}),/declaration/)
 assert.equal(count,4)
})
test('A 90 day grant is explicit, revocable and cannot be silently extended',async()=>{
 const {env,db,a}=await setup()
 await assert.rejects(activate(env,a,rules,{days:365}))
 await activate(env,a,rules,{days:90})
 const x=await one(db,'SELECT * FROM permits');assert.equal(x.expires-x.since,90*DAY)
 await disable(db,a.id,true)
 assert.equal((await one(db,'SELECT count(*) n FROM permits')).n,0)
})
test('Delegation exposes only status fields and can be revoked by the owner',async()=>{
 const {db,a,allow,add}=await setup();await allow();await add()
 const now=Date.now(),email='operator@example.org'
 await exec(db,"INSERT INTO accounts(id,login_hash,created) VALUES('operator','test-owner',0)")
 await exec(db,"INSERT INTO identity VALUES('operator',?)",email)
 await exec(db,"INSERT INTO google_accounts VALUES('op','operator')")
 const grant={action:'grant',email,days:7,confirm:true}
 await assert.rejects(access(db,a.id,{...grant,confirm:false},now))
 const {mine:[{id}]}=await access(db,a.id,grant,now)
 const see={action:'inspect',id}
 await assert.rejects(access(db,a.id,see,now))
 const response=await access(db,'operator',see,now)
 assert.deepEqual(Object.keys(response.rows[0]).sort(),['company','status','title','updated'])
 await assert.rejects(access(db,'operator',see,now+8*DAY))
 await assert.rejects(access(db,'operator',{id,action:'permit'},now))
 await access(db,'operator',{id,action:'pause'},now)
 assert.equal((await one(db,'SELECT count(*) n FROM permits')).n,0)
 await access(db,a.id,{action:'revoke',id},now)
 await assert.rejects(access(db,'operator',see,now))
})
test('Seven simulated UTC days, unique sends after skipped roles, no extra or stale submission',async t=>{
 const {env,db,a}=await setup()
 let at=Math.floor(Date.now()/DAY)*DAY+3500000
 t.mock.method(Date,'now',()=>at)
 await activate(env,a,{...rules,limit:20},{days:7})
 const sent=new Set()
 for(let n=0;n<7;n++){
  const items=Array.from({length:27},(_,i)=>fresh(5000+n*50+i,{first_published:new Date(at-10000-i*1000).toISOString()}))
  items.push({...fresh(90000+n),first_published:new Date(at-7*DAY).toISOString()})
  await storeBoard(db,'cloudflare',[...items,...items.map(j=>({...j,id:j.id+200000,location:{name:'New York'}}))])
  for(let pass=0;pass<2;pass++){
   await processAccount(db,a.id,'scheduled')
   for(let i=0;i<27;i++)await dispatch(env,{
    prepare:async j=>({ready:Number(j.job.split(':')[1])%50>=3,manual:['Review'],fields:[]}),
    submit:async(e,f,title,b,g,c)=>{assert.ok(await c());assert.ok(!sent.has(title));sent.add(title);return 'submitted'}
   })
  }
  assert.equal(sent.size,20*(n+1))
  at+=DAY
 }
 assert.equal((await one(db,"SELECT count(*) n FROM dispatches d JOIN applications a ON a.id=d.app JOIN posting_meta p ON p.id=a.job WHERE d.stage='submitted' AND d.stamp-p.published>=?",7*DAY)).n,0)
 assert.equal((await one(db,'SELECT count(*) n FROM permits WHERE expires>?',at)).n,0)
})

import {operations,init21,sendTasks,handleTask,consume,allowEmail} from '../src/tasks.mjs'
import {meter,reserve} from '../src/meter.mjs'
import {syncMail,outcomeType} from '../src/google.mjs'
test('Free registration, verified administrator, expiry and non-identifying operations metrics',async()=>{
 const {db,env}=await setup(),now=Date.now()
 await init21(db)
 env.ADMIN_HASH=await hash(p.email)
 await assert.rejects(operations(env,'user',null),{status:403})
 await exec(db,"INSERT INTO google_accounts VALUES('verified','user')")
 await assert.rejects(operations(env,'different',null),{status:403})
 const email='new-student@example.org'
 const out=await operations(env,'user',{kind:'invite',email},now)
 assert.equal(out.invites,1)
 assert.equal(JSON.stringify(out).includes(email),false)
 assert.equal(await allowEmail(env,email,now),true)
 assert.equal(await allowEmail(env,email,now+15*86400000),false)
 await operations(env,'user',{kind:'withdraw',email},now)
 assert.equal(await allowEmail(env,email,now),false)
 env.SIGNUP='open'
 assert.equal(await allowEmail(env,email),true)
})
test('Bound daily browser starts and per-user time are measured independently from billing',async()=>{
 const {env,db}=await setup(),now=Math.floor(Date.now()/86400000)*86400000+12000
 env.ADMIN_HASH=await hash(p.email)
 await exec(db,"INSERT INTO google_accounts VALUES('verified','user')")
 env.BROWSER_STARTS_DAY='2'
 await reserve(env,now);await reserve(env,now)
 await assert.rejects(reserve(env,now),/budget/)
 await meter(db,'user',now,now+2200);await meter(db,'user',now,now+1700)
 const metrics=await operations(env,'user',null,now+3000)
 assert.equal(metrics.stats.launches,2);assert.equal(metrics.seconds,5)
 assert.deepEqual(metrics.secondsByUser,[5])
 await reserve(env,now+86400000)
})
test('Queue fanout covers 1000 synthetic accounts in batches and claims each slot at most once',async()=>{
 const {env,db}=await setup(),now=Date.now()
 let packets=[],ran=0
 env.TASKS={sendBatch:async messages=>{assert.ok(messages.length<=100);packets.push(...messages)}}
 const ids=Array.from({length:1000},(_,i)=>'member-'+i)
 await sendTasks(env,'search',[...ids,...ids],now)
 assert.equal(packets.length,1000)
 for(const {body} of packets){
  assert.deepEqual(Object.keys(body),['kind','uid','key'])
  await exec(db,"INSERT INTO accounts(id,login_hash,created,enabled) VALUES(?,?,?,1)",body.uid,body.uid,now)
  assert.equal(await handleTask(env,body,now,{search:async()=>ran++}),'done')
  assert.equal(await handleTask(env,body,now,{search:async()=>ran++}),'duplicate')
 }
 assert.equal(ran,1000)
 assert.equal(await handleTask(env,packets[0].body,now+700000),'expired')
 assert.equal(await handleTask(env,{uid:'user',kind:'search',key:Math.floor(now/60000)+2},now),'expired')
 let ack=0
 await consume({messages:[{body:packets[0].body,ack:()=>ack++}]},env)
 assert.equal(ack,1)
})
test('Duplicate and revoked queue work cannot submit an application',async()=>{
 const {env,db,a,add,allow}=await setup()
 await allow();await add()
 const at=Date.now(),body={kind:'apply',uid:a.id,key:Math.floor(at/60000)}
 await disable(db,a.id,true)
 const run={apply:async(env,owner)=>dispatch(env,{owner,prepare:()=>assert.fail(),submit:()=>assert.fail()})}
 assert.equal(await handleTask(env,body,at,run),'done')
 assert.equal(await handleTask(env,body,at,run),'duplicate')
 assert.equal((await one(db,'SELECT COUNT(*) n FROM dispatches')).n,0)
})
test('Mailbox tracks positive and negative outcomes separately, never inferred from generic updates',async()=>{
 const now=Date.now(),row={...job,sent:now-10*86400000}
 const msg={internalDate:String(now),payload:{headers:[{name:'Subject',value:'Interview invitation - Data Analyst'},{name:'From',value:'jobs@cloudflare.com'},{name:'Authentication-Results',value:'mx.google.com; dmarc=pass'}]}}
 assert.equal(associate(msg,[row],'interview'),row)
 assert.equal(associate(msg,[row,row],'interview'),null)
 assert.equal(associate(msg,[row]),null)
 msg.payload.headers[0].value='Not selected — Data Analyst'
 assert.equal(associate(msg,[row],'rejected'),row)
 assert.equal(outcomeType('Update on your application'),"")
 assert.equal(outcomeType('Canceled interview invitation'),"")
 msg.payload.headers[1].value='unknown@fake.net'
 assert.equal(associate(msg,[row],'rejected'),null)
})
test('Opt-in Gmail follows pages and stores only deduplicated evidence and outcome labels',async t=>{
 const {env,db,add}=await setup()
 await add()
 const now=Date.now()
 await exec(db,"UPDATE applications SET status='reported'")
 await exec(db,"UPDATE mailbox SET secret=?",await seal(env,'user','test-only'))
 await exec(db,"INSERT INTO mail_options VALUES('user',1)")
 const fixture=async url=>{
  if(url.includes('oauth2.googleapis.com'))return Response.json({access_token:'fake'})
  if(url.includes('/messages?'))return Response.json(url.includes('pageToken=next')?{messages:[{id:'second'}]}:{messages:[{id:'first'}],nextPageToken:'next'})
  assert.ok(url.includes('format=metadata'))
  return Response.json({internalDate:String(now),payload:{headers:[{name:'Subject',value:url.includes('/first?')?'Application received - Data Analyst':'Interview invitation - Data Analyst'},{name:'From',value:'jobs@cloudflare.com'},{name:'Authentication-Results',value:'mx.google.com; dmarc=pass'}]}})
 }
 t.mock.method(globalThis,'fetch',fixture)
 await syncMail(env,'user',true)
 await exec(db,'UPDATE mailbox SET checked=0')
 await syncMail(env,'user',true)
 assert.equal((await one(db,"SELECT count(*) n FROM receipts")).n,1)
 assert.equal((await one(db,"SELECT count(*) n FROM mail_events WHERE kind='interview'")).n,1)
 assert.equal((await one(db,"SELECT total FROM mailbox")).total,1)
})
test('Board focus rotates accounts and ignores expired, changed, or paused grants',async()=>{
 const {scheduledBoards,planBoards}=await import('../src/queue.mjs')
 const {db}=await setup()
 const uid='user',now=Date.now(),first=supported.slice(0,36),other=supported.slice(100,136)
 const list=(slot)=>scheduledBoards(db,slot,now)
 const grant=async(id,companies)=>exec(db,"INSERT INTO permits VALUES(?,1,'v',?,?,?,20)",id,JSON.stringify(companies),now-1000,now+500)
 assert.deepEqual(await list(90),planBoards(90))
 await grant(uid,first)
 assert.deepEqual(await list(90),planBoards(90,first,90))
 await exec(db,"INSERT INTO accounts(id,login_hash,created,prefs,current_pdf,revision,enabled) VALUES('z','zz',0,'{}','v',1,1)")
 await grant('z',other)
 assert.deepEqual(await list(90),planBoards(90,first,45))
 assert.deepEqual(await list(91),planBoards(91,other,45))
 assert.deepEqual(await list(92),planBoards(92,first,46))
 await exec(db,"UPDATE accounts SET enabled=0 WHERE id='z'")
 assert.deepEqual(await list(91),planBoards(91,first,91))
 await exec(db,"UPDATE accounts SET revision=revision+1 WHERE id='user'")
 assert.deepEqual(await list(90),planBoards(90))
 await exec(db,'UPDATE accounts SET enabled=1,revision=1')
 assert.deepEqual(await scheduledBoards(db,90,now+500),planBoards(90))
})
test('Open signup isolates new Google accounts and does not enroll them in Gmail or auto-apply',async t=>{
 const {env,db}=await setup()
 env.SIGNUP='open'
 delete env.BETA_USERS
 let identity={sub:'person-1',email:'one@example.org',email_verified:false}
 t.mock.method(globalThis,'fetch',async url=>{
  if(String(url).includes('oauth2.googleapis.com'))return Response.json({access_token:'fixture'})
  assert.equal(String(url),'https://openidconnect.googleapis.com/v1/userinfo')
  return Response.json(identity)
 })
 async function login(){
  const {state,url}=await startGoogle(env)
  assert.equal(new URL(url).searchParams.get('scope'),'openid email')
  return finishGoogle(env,new URL(origin+'/api/callback?code=sample&state='+state),state,null)
 }
 assert.equal((await login()).error,'verify')
 identity.email_verified=true
 const first=(await login()).login
 assert.ok(first&&first!=='user')
 assert.equal((await login()).login,first)
 identity={sub:'person-2',email:'two@example.org',email_verified:true}
 const next=(await login()).login
 assert.ok(next&&next!==first&&next!=='user')
 for(const uid of [first,next]){
  for(const table of ['pdfs','mailbox','applications','permits']){
   assert.equal((await one(db,'SELECT COUNT(*) n FROM '+table+' WHERE uid=?',uid)).n,0)
  }
  assert.equal((await one(db,'SELECT prefs FROM accounts WHERE id=?',uid)).prefs,null)
 }
})
test('Public demo blocks connections and private APIs still require a session',async()=>{
 const {env}=await setup()
 env.SIGNUP='open'
 const {default:worker}=await import('../src/worker.mjs')
 env.GOOGLE_SECRET='local-test-only'
 delete env.BETA_USERS
 const config=await worker.fetch(new Request(origin+'/api/config'),env)
 assert.deepEqual(await config.json(),{open:true,google:true})
 for(const name of ['desk','operations','candidates']){
  assert.equal((await worker.fetch(new Request(origin+'/api/'+name),env)).status,401)
 }
 const html=readFileSync('public/demo.html','utf8')
 assert.match(html,/data-demo="public"/)
 assert.match(html,/connect-src 'none'/)
 assert.match(readFileSync('public/index.html','utf8'),/href="\/demo"/)
})
test('A shortfall never adds stale, undated or unsupported records to the automatic queue',async()=>{
 const {env,db,a}=await setup()
 await activate(env,a,{...rules,limit:20})
 await storeBoard(db,'reddit',[fresh(801,{first_published:at(9*DAY)}),fresh(802,{first_published:null})])
 await storeBoard(db,'stripe',[fresh(803,{first_published:at(3600000)})])
 await storeBoard(db,'cloudflare',[fresh(804,{first_published:at(3600000)})])
 await processAccount(db,a.id,'scheduled')
 assert.equal((await one(db,'SELECT count(*) n FROM applications')).n,1)
 assert.equal((await one(db,'SELECT job FROM applications')).job,'cloudflare:804')
 assert.equal((await one(db,'SELECT count(*) n FROM jobs')).n,4)
})
test('A reason refresh corrects export license wording without scheduling a retry or modifying history dates',async t=>{
 const {env,db,a,add}=await setup()
 await add()
 const form={...doc,absolute_url:job.url,content:'Applicants must work without sponsorship for an export license.'}
 const before=await one(db,"SELECT updated FROM applications WHERE id='a'")
 await exec(db,"INSERT INTO dispatches VALUES('a','user',1,'review',7,NULL,NULL,'schedule')")
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  assert.equal(opts.method||'GET','GET')
  return Response.json(form)
 })
 const recheck=()=>handleApply(env,a,{id:'a',revision:1,refreshReason:true},'/api/prepare')
 await recheck()
 const row=await one(db,"SELECT updated,detail,status FROM applications WHERE id='a'")
 assert.match(row.detail,/export license condition/)
 assert.equal(row.status,'review')
 assert.equal(row.updated,before.updated)
 assert.equal((await one(db,'SELECT stamp FROM dispatches')).stamp,7)
 await exec(db,'UPDATE applications SET detail=?',waitingNotice)
 await recheck()
 assert.equal((await one(db,"SELECT detail FROM applications")).detail,waitingNotice)
})
import {runSupply,indexHot,hotBoards,enrichRecent} from '../src/supply.mjs'
import {duties} from '../public/duties.mjs'
const realWork='Query customer data using SQL. Design retention dashboards for operations in Tableau.'
test('Description proof requires an analyst title plus tools and work, with negative title controls',()=>{
 assert.match(duties('Product Analyst',realWork),/SQL.*dashboards/)
 assert.ok(duties('BI Analyst','Develop business dashboards in Power BI.'))
 for(const title of ['Lead Product Analyst','Security Operations Analyst','Lab Product Analyst','Senior BI Analyst','GTM AI Engineer','VP, Commercial Analyst','Senior Operations Analyst'])assert.equal(duties(title,realWork),'')
 for(const text of ['SQL Tableau Excel Python','Work with the data team.','Analyze usage metrics and build dashboards.',''])assert.equal(duties('Product Analyst',text),'')
})
test('Explicit opt-in preserves the grant and picks up shared evidence even for a previously viewed role',async()=>{
 const {db,a,env}=await setup()
 await activate(env,a)
 const grant=()=>one(db,'SELECT * FROM permits WHERE uid=?',a.id)
 const get=()=>one(db,'SELECT * FROM accounts WHERE id=?',a.id)
 const g=await grant(),user=await get()
 const b={scope:'analyst-duties',accept:true,revision:user.revision,since:g.since,expires:g.expires}
 const update=data=>handleApply(env,user,data,'/api/analyst-duties')
 await assert.rejects(update({...b,accept:false}))
 await assert.rejects(update({...b,expires:g.expires+1}))
 await storeBoard(db,'cloudflare',[fresh(837,{title:'Product Analyst'})])
 await exec(db,'INSERT INTO recommendation_views VALUES(?,?,?,0)',a.id,'cloudflare:837',Date.now())
 const read=async()=>realWork
 const counts=await enrichRecent(db,Date.now(),read)
 assert.equal(counts.positive,1)
 assert.equal((await matches(db,user)).length,0)
 assert.equal((await matches(db,user,'all'))[0].related,true)
 await update(b)
 const active=await get()
 assert.deepEqual({...await grant(),revision:g.revision},{...g})
 assert.equal((await grant()).revision,active.revision)
 assert.ok(JSON.parse(active.prefs).filters.analystDuties)
 await assert.rejects(update(b))
 const [hit]=await matches(db,active)
 assert.ok(hit.dutyMatch&&hit.timely&&hit.shown)
 await processAccount(db,a.id,'scheduled')
 assert.equal((await one(db,'SELECT job FROM applications')).job,'cloudflare:837')
 await processAccount(db,a.id,'scheduled')
 assert.equal((await one(db,'SELECT count(*) n FROM applications')).n,1)
})
test('Changed duties cannot be authorized from stale labels, including at the live form boundary',()=>{
 const pref={...p,filters:{analystDuties:true}}
 const j={...job,title:'Operations Analyst',evidence:realWork}
 const d={...doc,title:j.title,content:realWork}
 assert.equal(makePlan(j,pref,d).ready,true)
 assert.throws(()=>makePlan(j,pref,{...d,content:'Scheduling customer visits.'}),/changed/)
 assert.throws(()=>makePlan(j,p,d),/changed/)
})
test('Public priority refresh is bounded, idempotent, observes cooldowns and keeps high-experience jobs out of automatic slots',async()=>{
 const {db,a,env}=await setup()
 const now=Date.now(),slot=Math.floor(now/60000)
 await activate(env,a,{...rules,analystDuties:true})
 await storeBoard(db,'cloudflare',[fresh(435,{title:'Product Analyst'})],now-3700000)
 await storeBoard(db,'figma',[fresh(436,{title:'Operations Analyst',first_published:at(9*DAY)})],now-3700000)
 const called=[]
 const run=()=>runSupply(env,slot,now,async()=>realWork+' Requires 3+ years in product analytics.',async(db,board)=>called.push(board))
 const [x,y]=await Promise.all([run(),run()])
 assert.equal([x,y].filter(Boolean).length,1)
 assert.deepEqual(called,['cloudflare'])
 assert.deepEqual(await hotBoards(db,now),[])
 const updated=await one(db,'SELECT * FROM accounts WHERE id=?',a.id)
 const hit=(await matches(db,updated)).find(j=>j.id==='cloudflare:435')
 assert.equal(hit.timely,false)
 assert.match(hit.caution,/Experience/)
 await processAccount(db,a.id,'scheduled')
 assert.equal((await one(db,'SELECT count(*) n FROM applications')).n,0)
})

test('Lever verification loss revokes timely status and a repost cannot reset an old opening',async()=>{
 const {db,a}=await setup()
 const board='palantir',id='50000000-0000-4000-b000-000000000001'
 const row={id,title:'Data Analyst',location:{name:'Seattle'},publicUrl:'https://jobs.lever.co/palantir/'+id}
 const store=async date=>{await storeBoard(db,board,[{...row,first_published:date}]);return (await matches(db,a))[0]}
 assert.equal((await store(at(DAY))).timely,true)
 assert.equal((await store(null)).timely,false)
 assert.equal((await store(at(10*DAY))).timely,false)
 assert.equal((await store(at(DAY))).timely,false)
})

test('Scheduled Lever dispatch requires the same verified publication date at preflight',async()=>{
 const {sources,provider,upstreamSlug}=await import('../public/catalog.mjs')
 const k=Object.keys(sources).find(k=>provider(k)==='lever'&&supported.includes(sources[k]))
 const id='51000000-0000-4000-b000-000000000002',key=k+':'+id
 for(const state of ['absent','undated','changed','same']){
  const {db,env,a,allow,get}=await setup()
  await allow()
  const published=at(DAY),url='https://jobs.lever.co/'+upstreamSlug(k)+'/'+id
  await storeBoard(db,k,[{id,title:'Data Analyst',location:{name:'Seattle'},publicUrl:url,first_published:published}])
  await record(db,a,{...job,id:key,company:sources[k],url},'review','lever',newMatch,null,'a').run()
  let checks=0,starts=0
  const prepare=async()=>{checks++;return {ready:true,source:state==='absent'?undefined:{first_published:state==='same'?published:state==='changed'?at(2*DAY):null}}}
  const submit=async(env,f,title,bytes,guard,commit)=>{starts++;assert.ok(await guard());assert.ok(await commit());return 'submitted'}
  await dispatch(env,{prepare,submit})
  await dispatch(env,{prepare,submit})
  assert.equal(checks,1,state)
  assert.equal(starts,state==='same'?1:0,state)
  assert.equal(await get(),state==='same'?'submitted':'review',state)
 }
})

async function scheduledPanel(database){
 const {sources,provider,upstreamSlug}=await import('../public/catalog.mjs')
 const k=Object.keys(sources).find(k=>provider(k)==='ashby'&&supported.includes(sources[k]))
 const id='52000000-0000-4000-b000-000000000003',key=k+':'+id
 const h=await setup(database)
 await h.allow()
 const published=at(3600000),url='https://jobs.ashbyhq.com/'+upstreamSlug(k)+'/'+id
 await storeBoard(h.db,k,[{id,title:job.title,location:{name:job.location},publicUrl:url,first_published:published}])
 await record(h.db,h.a,{...job,id:key,company:sources[k],url},'review','ashby',newMatch,null,'a').run()
 const prepare=async()=>({ready:true,source:{first_published:published},kind:'ashby',url:url+'/application',fields:[]})
 return {...h,prepare}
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
test('Late declaration before click leaves a review record and allows exactly one replacement',async context=>{
 const database=await optionalLocalD1(context)
 const {sendPanel}=await import('../src/ashby-panel.mjs')
 const {totals}=await import('../public/progress.mjs')
 const {db,env,add,get,prepare}=await scheduledPanel(database)
 let reserved=false,clicks=0,replacements=0
 const page={evaluate:async(fn,arg)=>{
  if(!arg)return reserved?'I certify these answers':'Apply'
  if(arg.phase==='send')clicks++
  return ({fill:'typed',attach:'attached'})[arg.phase]||'ok'
 }}
 const submit=async(env,f,title,bytes,guard,commit)=>sendPanel(page,f,title,bytes,guard,async()=>reserved=await commit(),()=>true)
 await dispatch(env,{prepare,submit})
 assert.equal(reserved,true)
 assert.equal(clicks,0)
 await add('b','cloudflare:123457')
 const replacement=async(env,f,title,bytes,guard,commit)=>{
  assert.equal(title,job.title+' b')
  assert.ok(await commit())
  replacements++
  return 'submitted'
 }
 const run=()=>dispatch(env,{prepare:async()=>makePlan(job,p,doc),submit:replacement})
 await Promise.all([run(),run()])
 await run()
 assert.deepEqual([await get(),await get('b'),replacements],['review','submitted',1])
 const rows=(await db.prepare('SELECT status,channel,detail,stage,mode,stamp AS dispatchAt FROM applications JOIN dispatches ON id=app WHERE applications.uid=? ORDER BY id').bind('user').all()).results
 assert.match(rows[0].detail,/declaration/)
 const t=totals(rows,rows[1].dispatchAt)
 assert.deepEqual([t.review,t.held,t.uncertain,t.site,t.email,t.today],[1,0,0,1,0,1])
})

test('A matching error string, unreadable page or lost response cannot release the reservation',async()=>{
 for(const reason of ['declaration','layout','timeout','verification','unverified']){
  const {env,db,add,prepare,get}=await scheduledPanel()
  let calls=0
  const submit=async(env,f,title,bytes,guard,commit)=>{
   calls++
   assert.ok(await commit())
   throw Object.assign(Error(reason),{name:'BeforeClick'})
  }
  await dispatch(env,{prepare,submit})
  await add('b','cloudflare:123457')
  await dispatch(env,{prepare,submit})
  assert.equal(calls,1)
  assert.equal(await get(),'uncertain')
  assert.equal((await one(db,'SELECT stage FROM dispatches WHERE app=?','a')).stage,'uncertain')
  assert.equal(await get('b'),'review')
 }
})
test('A definite stop cannot overwrite a newer reservation or a swept dispatch',async()=>{
 const {checkPage}=await import('../src/declarations.mjs')
 for(const state of ['sending','uncertain']){
  const {env,db,prepare,get}=await scheduledPanel()
  const submit=async(env,f,title,bytes,guard,commit)=>{
   assert.ok(await commit())
   await exec(db,'UPDATE dispatches SET stamp=stamp+1,stage=? WHERE app=?',state,'a')
   await exec(db,'UPDATE applications SET status=? WHERE id=?',state,'a')
   await checkPage({evaluate:async()=>'I certify these answers'},[],true,true)
  }
  assert.equal(await dispatch(env,{prepare,submit}),undefined)
  assert.equal((await one(db,'SELECT stage FROM dispatches WHERE app=?','a')).stage,state)
  assert.equal(await get(),state)
 }
})
test('Permission expiry during fill prevents reservation without stranding a filling row',async()=>{
 const {db,env,get,prepare}=await scheduledPanel()
 let committed
 const submit=async(env,f,title,bytes,guard,commit)=>{
  await exec(db,'UPDATE permits SET expires=? WHERE uid=?',Date.now()-1,'user')
  committed=await commit()
  throw Error('paused')
 }
 await dispatch(env,{prepare,submit})
 assert.equal(committed,false)
 assert.equal(await get(),'review')
 assert.equal((await one(db,'SELECT stage FROM dispatches WHERE app=?','a')).stage,'review')
})
test('Repeated commit calls cannot undo the first reservation after an ambiguous click',async()=>{
 const {env,get,prepare}=await scheduledPanel()
 const flags=[]
 const submit=async(env,f,title,bytes,guard,commit)=>{
  flags.push(await commit(),await commit())
  throw Error('unknown')
 }
 await dispatch(env,{prepare,submit})
 assert.deepEqual(flags,[true,false])
 assert.equal(await get(),'uncertain')
})
test('At 19 of 20 the scheduler refills a definite stop, never an ambiguous one',async context=>{
 const {checkPage}=await import('../src/declarations.mjs')
 const {runTurn}=await import('../src/dispatch.mjs')
 const {totals}=await import('../public/progress.mjs')
 let now=Math.floor(Date.now()/DAY)*DAY+4*3600000
 context.mock.method(Date,'now',()=>now)
 for(const late of ['declaration','lost']){
  const {env,db,a}=await setup()
  await activate(env,a,{...rules,limit:20})
  const permit=await one(db,'SELECT since,expires,limit_n,revision FROM permits')
  const jobs=Array.from({length:22},(_,i)=>fresh(7000+i,{first_published:at(1000*(i+1))}))
  await storeBoard(db,'cloudflare',jobs)
  const seen=new Set(),clicked=[]
  const run=(env,options)=>dispatch(env,{...options,
   prepare:async()=>({ready:true}),
   submit:async(e,f,title,bytes,guard,commit)=>{
    if(!await commit())throw Error('paused')
    seen.add(title)
    if(seen.size===20&&late==='declaration')await checkPage({evaluate:async()=>'I certify these answers'},[],false,true)
    clicked.push(title)
    if(seen.size===20&&late==='lost')throw Error('declaration')
    return 'submitted'
   }
  })
  const tick=async()=>{now+=60000;await runTurn(env,a.id,run,now)}
  await processAccount(db,a.id,'scheduled')
  for(let i=0;i<20;i++)await tick()
  const stopped=late==='declaration'
  assert.equal(clicked.length,stopped?19:20)
  assert.equal((await one(db,'SELECT last_run FROM accounts')).last_run===0,stopped)
  for(let i=0;i<3;i++){
   await processAccount(db,a.id,'scheduled')
   await tick()
  }
  assert.equal(clicked.length,20)
  assert.equal(new Set(clicked).size,20)
  assert.equal(seen.size,stopped?21:20)
  const rows=(await db.prepare('SELECT status,stage,mode,stamp AS dispatchAt,channel FROM applications JOIN dispatches ON app=id WHERE applications.uid=?').bind(a.id).all()).results
  const r=totals(rows,now)
  assert.deepEqual([r.site,r.email,r.review,r.uncertain,r.held,r.today],stopped?[20,0,1,0,0,20]:[19,0,0,1,1,19])
  assert.deepEqual(await one(db,'SELECT since,expires,limit_n,revision FROM permits'),permit)
 }
})

test('Analyst I requires an active opt-in, a recent posting and a fresh description at preflight',async context=>{
 const {db,a,env}=await setup(await optionalLocalD1(context))
 await activate(env,a,{...rules,analystDuties:true})
 const active=await one(db,'SELECT * FROM accounts WHERE id=?',a.id)
 const permit=()=>one(db,'SELECT * FROM permits WHERE uid=?',a.id)
 const before=await permit()
 await storeBoard(db,'cloudflare',[
  fresh(701,{title:'Analyst I - REMOTE',first_published:at(3600000)}),
  fresh(702,{title:'Junior Analyst',first_published:at(7*DAY)}),
  fresh(703,{title:'Product Data Analyst',first_published:at(4*3600000)}),
  fresh(704,{title:'Analyst, Early Career (Full Stack)',first_published:at(9*DAY)})
 ])
 assert.deepEqual(await matches(db,active),[])
 const seen=[]
 const read=async row=>{seen.push(row.id);return row.id==='cloudflare:701'?realWork:'SQL is not required. You will not analyze data.'}
 await enrichRecent(db,Date.now(),read)
 await enrichRecent(db,Date.now(),read)
 assert.deepEqual(seen,['cloudflare:701','cloudflare:703'])
 const candidates=await matches(db,active)
 assert.deepEqual(candidates.map(j=>j.id),['cloudflare:701'])
 assert.ok(candidates[0].dutyMatch&&candidates[0].timely)
 const prefs=JSON.parse(active.prefs)
 const inactive={...active,prefs:JSON.stringify({...prefs,filters:{...prefs.filters,analystDuties:false}})}
 assert.deepEqual(await matches(db,inactive),[])
 const excluded={...active,prefs:JSON.stringify({...prefs,filters:{...prefs.filters,excluded:['Cloudflare']}})}
 assert.deepEqual(await matches(db,excluded),[])
 await processAccount(db,a.id,'scheduled')
 let prepared=0,sends=0
 const options={
  prepare:async (j,profile)=>{prepared++;return makePlan(j,profile,{...doc,id:701,title:j.title,content:'Schedule visits. You do not analyze data with SQL.'})},
  submit:async()=>{sends++;return 'submitted'}
 }
 await dispatch(env,options)
 await dispatch(env,options)
 assert.deepEqual([prepared,sends],[1,0])
 assert.equal((await one(db,"SELECT COUNT(*) n FROM applications WHERE uid=? AND status='review'",a.id)).n,1)
 assert.deepEqual(await permit(),before)
})

test('Adding searchable employers cannot silently widen an existing company snapshot',async()=>{
 const {db,a,env,allow}=await setup()
 const company='Koddi',jid='koddi:123456'
 assert.ok(supported.includes(company))
 const prior=supported.filter(x=>x!==company)
 await assert.rejects(activate(env,a,rules,{companies:prior}),/available companies changed/)
 assert.equal((await one(db,'SELECT count(*) n FROM permits')).n,0)
 await allow()
 await exec(db,'UPDATE permits SET companies=? WHERE uid=?',JSON.stringify(prior),a.id)
 const before=await one(db,'SELECT * FROM permits WHERE uid=?',a.id)
 const now=Date.now()
 const j={...job,id:jid,company,url:'https://job-boards.greenhouse.io/koddi/jobs/123456'}
 await exec(db,'INSERT INTO jobs VALUES(?,?,?,?,?,?)',jid,company,j.title,j.location,j.url,now)
 await exec(db,'INSERT INTO posting_meta VALUES(?,?,?,?,?,?,?,?,?,?)',jid,company,jid,null,'example opening',now-60000,null,now,now,1)
 await record(db,a,j,'review','greenhouse',newMatch,null,'new-source').run()
 let calls=0
 const check=async()=>{calls++;return {ready:false}}
 await dispatch(env,{prepare:check,submit:check})
 assert.equal(calls,0)
 assert.equal((await one(db,'SELECT count(*) n FROM dispatches')).n,0)
 assert.equal((await one(db,'SELECT status FROM applications WHERE id=?','new-source')).status,'review')
 assert.deepEqual(await one(db,'SELECT * FROM permits WHERE uid=?',a.id),before)
 // Positive control in this isolated DB only. A fresh explicit snapshot
 // containing this company reaches preparation for exactly the same job.
 await exec(db,'UPDATE permits SET companies=? WHERE uid=?',JSON.stringify(supported),a.id)
 await dispatch(env,{prepare:async()=>{calls++;return {ready:false,fields:[],manual:['Fixture hold']}},submit:assert.fail})
 assert.equal(calls,1)
})
