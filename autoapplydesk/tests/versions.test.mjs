import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {hash} from '../src/queue.mjs'
import worker from '../src/worker.mjs'
import {activeFiles,chooseVersion,companyMix,postAge,postLabel} from '../public/versions.mjs'
import {searchJobs} from '../public/discovery.mjs'
import {DAY} from '../public/freshness.mjs'
const files=activeFiles([['da','DA',['Tableau','Excel','SQL']],['ds','DS',['Python','SQL','R']],['ml','MLE',['PyTorch','AWS','Python']],['old',null,['AWS','Excel','Tableau','SQL','Python']]].map(([id,track,s])=>({id,track,skills:JSON.stringify(s)})),'ds')
test('Compare active files, prioritize actual job keywords over a label, and keep stable ties',()=>{
 assert.equal(files.length,3)
 for(const [title,want] of [['Data Analyst','da'],['Data Scientist','ds'],['ML Engineer','ml']]){
  assert.equal(chooseVersion({title},files,'ds').pdf,want)
  assert.equal(chooseVersion({title},files.slice(0,1),'da').pdf,'da')
 }
 assert.equal(chooseVersion({title:'Data Scientist',skillTags:'["Excel","Tableau"]'},files,'ds').pdf,'da')
 assert.equal(chooseVersion({title:'Designer'},files,'ds').pdf,'ds')
})
test('Employer mix and relative posting buckets never turn edits or discovery into publication',()=>{
 const now=Date.now(),job={id:'cloudflare:1',company:'Cloudflare',title:'Data Analyst',dated:1,published:now-100}
 for(const [days,label] of [[0,'day'],[1,'week'],[7,'month'],[30,'older'],[-1,'unknown']])assert.equal(postAge({...job,published:now-days*DAY},now),label)
 assert.equal(postAge({...job,dated:0,edited:now},now),'unknown')
 assert.match(postLabel({first_seen:now,edited:now},true,now),/发布时间未知/)
 assert.equal(postAge({...job,url:'https://test.wd1.myworkdayjobs.com/jobs'},now),'week')
 const rows=[job,job,job,{...job,company:'Figma',published:now-5*DAY}]
 assert.equal(companyMix(rows)[1].company,'Figma')
 assert.equal(searchJobs(rows,{query:'数据分析师',days:'1'},now).length,3)
})
test('Migrate existing account, save different PDFs per role, keep history, block foreign versions',async t=>{
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec("DROP TABLE resume_tracks;INSERT INTO meta VALUES('schema-0230',1)")
 const db={prepare(q){const s=d.prepare(q);return {bind(...v){return {run:()=>({meta:s.run(...v)}),first:async()=>s.get(...v)??null,all:async()=>({results:s.all(...v)})}}}},async batch(stmts){d.exec('BEGIN');try{const r=stmts.map(s=>s.run());d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}}
 const now=Date.now()
 for(const u of ['a','b']){
  d.prepare('INSERT INTO accounts(id,login_hash,created) VALUES(?,?,?)').run(u,u,now)
  d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(await hash(u),u,now+600000)
 }
 async function request(path,b,code=200,u='a',track='',skills=''){
  const origin='https://example.org',body=typeof b==='string'?b:JSON.stringify(b)
  const r=await worker.fetch(new Request(origin+'/api/'+path,{method:b?'POST':'GET',headers:{origin,cookie:'__Host-desk='+u,'X-Desk':'1','X-Skills':skills,'X-Name':track+'.pdf','X-Track':track,'Content-Length':String(body?.length||0)},body}),{DB:db})
  const v=await r.json()
  assert.equal(r.status,code,path+' '+JSON.stringify(v.error))
  return v
 }
 const upload=async(k,tags,u='a')=>(await request('pdf','%PDF-1.5\n'+k+tags+'\n%%EOF',200,u,k,tags)).id
 const da=await upload('DA','SQL|Tableau')
 const pref={first:'Test',last:'Student',name:'Test Student',email:'student@example.org',daily:5,remote:'any',level:'graduate',searchOnly:true,schedule:true,roles:['Data Analyst','Machine Learning Engineer','Data Scientist'],schoolName:'Example University',studyField:'Statistics',revision:1}
 await request('profile',pref)
 const ml=await upload('MLE','AWS|PyTorch')
 const ds=await upload('DS','R|Python')
 const foreign=await upload('MLE','Python','b')
 for(const [id,title] of [['figma:11','Data Analyst'],['stripe:12','Machine Learning Engineer'],['discord:13','Data Scientist']]){
  const company=id.split(':')[0]
  d.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?)').run(id,company,title,'Seattle, WA','https://example.org/jobs/'+id,now)
  d.prepare('INSERT INTO posting_meta VALUES(?,?,NULL,NULL,?,?,?,?,?,1)').run(id,company,title.toLowerCase()+'|seattle',now-1000,null,now,now)
 }
 const desk=()=>request('desk')
 const result=await desk(),revision=result.revision
 assert.ok(result.enabled&&!result.permit)
 assert.equal(result.profile.studyField,'Statistics')
 assert.equal(result.files.length,3)
 assert.equal(result.recs.find(x=>x.id==='stripe:12').pdf,ml)
 await request('save',{job:'stripe:12',pdf:foreign,revision},404)
 await request('resume-track',{track:'MLE',id:foreign,revision},404)
 await request('save',{job:'stripe:12'})
 await request('run',{})
 let list=(await desk()).apps
 assert.deepEqual(Object.fromEntries(list.map(a=>[a.job,a.pdf])),{'figma:11':da,'stripe:12':ml,'discord:13':ds})
 const j=list.find(x=>x.job==='stripe:12')
 await request('swap',{id:j.id,pdf:foreign,revision},404)
 await request('external',{title:'Analyst',company:'Sample',status:'review',pdf:foreign,revision},404)
 await request('status',{id:j.id,status:'reported'})
 await request('swap',{id:j.id,pdf:da,revision},409)
 const ml2=await upload('MLE','Python|PyTorch')
 const after=await desk()
 assert.equal(after.files.find(x=>x.id===ml).track,null)
 assert.equal(after.files.find(x=>x.id===ml2).track,'MLE')
 assert.equal(after.apps.find(x=>x.id===j.id).pdf,ml)
 assert.equal(d.prepare('SELECT COUNT(*) n FROM dispatches').get().n,0)
})
