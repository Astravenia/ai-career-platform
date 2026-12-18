import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {resumeInfo,extractSkills,personalize,due,phase,ordered} from '../public/student.mjs'
import {matchesTab} from '../workday-helper/apply.mjs'
import worker from '../src/worker.mjs'
import {hash} from '../src/queue.mjs'
import {enrichRecent} from '../src/supply.mjs'

test('Resume suggests fields and roles without supplying private declarations',()=>{
 const info=resumeInfo('Alex Chen\nalex@example.org | 206-555-0102 | linkedin.com/in/alex\nData Analyst\nSQL, Python, Tableau, PowerBI, A/B tests. Go to market and R&D')
 assert.deepEqual(info.contact,{first:'Alex',last:'Chen',phone:'2065550102',linkedin:'https://linkedin.com/in/alex',email:'alex@example.org'})
 assert.equal(info.suggested[0],'Data Analyst')
 assert.deepEqual(info.found,['SQL','Python','Tableau','Power BI','A/B testing'])
 assert.equal(resumeInfo(' ').readable,false)
 assert.deepEqual(extractSkills('R, JavaScript, PyTorch'),['R','PyTorch'])
})
test('Score requires evidence and risks rank behind suitable jobs',()=>{
 const job={title:'Data Analyst',dated:1,published:Date.now()-1000,skillTags:'["SQL","R"]'}
 const good=personalize(job,['SQL','Python'])
 assert.deepEqual(good.shared,['SQL'])
 assert.deepEqual(good.other,['R'])
 assert.ok(good.score>personalize(job,['Python']).score)
 assert.deepEqual(personalize({...job,skillTags:null},['SQL']).shared,[])
 assert.equal(ordered([{...good,caution:'Experience requirement'},good])[0],good)
 assert.equal(phase({status:'reported'}),'applied')
 assert.ok(due({status:'interview',followUp:'2026-05-03'},'2026-05-03'))
 assert.ok(!due({status:'offer',followUp:'2026-05-03'},'2026-05-04'))
})
test('Extension job boundaries and application paths',()=>{
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
 for(const [url,end] of [['https://job-boards.greenhouse.io/demo/jobs/42',''],['https://jobs.ashbyhq.com/demo/'+id,'/application'],['https://jobs.lever.co/demo/'+id,'/apply'],['https://acme.wd1.myworkdayjobs.com/careers/job/NY/Role_1','/apply']]){
  const p={url,version:2}
  assert.ok(matchesTab(url+end+'?utm_source=example',p))
  for(const v of [url+'2',url.replace('https:','http:'),url.replace('.com/','.com.fake/').replace('.io/','.io.fake/').replace('.co/','.co.fake/'),url+'/other',url.replace('https://','https://user@')])assert.ok(!matchesTab(v,p),v)
 }
 const url='https://job-boards.greenhouse.io/demo/jobs/42'
 assert.ok(!matchesTab(url+'?gh_jid=41',{url,version:2}))
 assert.ok(!matchesTab('https://example.org/',{url:'https://example.org/',version:2}))
})
test('Offline Worker journey from old schema to search, notes, external jobs and deletion',async t=>{
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec("DROP TABLE tracker_notes; DROP TABLE job_skills; INSERT INTO meta VALUES('schema-0221',1)")
 const db={prepare(q){const s=d.prepare(q);return {bind(...v){return {run:()=>({meta:s.run(...v)}),first:async()=>s.get(...v)??null,all:async()=>({results:s.all(...v)})}}}},async batch(stmts){d.exec('BEGIN');try{const r=stmts.map(s=>s.run());d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}}
 const now=Date.now()
 for(const uid of ['a','b']){
  d.prepare('INSERT INTO accounts(id,login_hash,created) VALUES(?,?,?)').run(uid,uid,now)
  d.prepare('INSERT INTO sessions VALUES(?,?,?)').run(await hash(uid),uid,now+60000)
 }
 const api=async(path,body,expected=200,user='a')=>{
  const origin='https://example.org',input=typeof body==='string'?body:JSON.stringify(body)
  const req=new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,'X-Desk':'1',cookie:'__Host-desk='+user,'Content-Length':String(input?.length||0),'X-Skills':'SQL|Tableau','X-Name':'Sample.pdf'},body:input})
  const res=await worker.fetch(req,{DB:db}),data=await res.json()
  assert.equal(res.status,expected,path+' / '+data.error)
  return data
 }
 await api('desk')
 await api('pdf','%PDF-1.6\n% Synthetic test\n%%EOF')
 const p={name:'Alex Chen',first:'Alex',last:'Chen',email:'a@example.org',roles:['Data Analyst'],daily:3,level:'graduate',remote:'any',searchOnly:true,schedule:true,revision:1}
 await api('profile',{...p,github:'invalid'},400)
 await api('profile',p)
 await api('profile',p,409)
 for(const name of ['permit','queue','prepare'])await api(name,{revision:2},409)
 const key='figma:42'
 d.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?)').run(key,'Figma','Data Analyst','Seattle, WA','https://job-boards.greenhouse.io/figma/jobs/42',now)
 d.prepare('INSERT INTO posting_meta VALUES(?,?,NULL,NULL,?,?,?,?,?,1)').run(key,'Figma','data analyst|seattle',now-1500,null,now,now)
 await enrichRecent(db,now,async()=> 'Use SQL and Python to run reports.')
 const desk=await api('desk')
 assert.equal(desk.enabled,true)
 assert.equal(desk.profile.sponsor,'')
 assert.equal(desk.permit,null)
 assert.deepEqual(desk.recs[0].shared,['SQL'])
 assert.deepEqual(desk.recs[0].other,['Python'])
 await api('run',{})
 const row=(await api('desk')).apps[0]
 assert.equal(row.status,'review')
 assert.equal(row.receipt,null)
 assert.equal(d.prepare('SELECT count(*) n FROM dispatches').get().n,0)
 await api('save',{job:key},400)
 const note={id:row.id,note:'Follow up',followUp:'2026-05-03',version:0}
 await api('note',{...note,followUp:'2026-02-30'},400)
 await api('note',note,409,'b')
 await api('note',note)
 await api('note',note,409)
 await api('note',{...note,version:1,note:'Interview notes'})
 assert.equal((await api('desk')).apps[0].note,'Interview notes')
 assert.equal((await api('desk',undefined,200,'b')).apps.length,0)
 for(const status of ['reported','interview','offer'])await api('status',{id:row.id,status})
 const input={company:'Example',title:'Analyst',status:'review',url:'https://example.org/careers',revision:2}
 await api('external',{...input,url:'javascript:void(0)'},400)
 await api('external',input)
 await api('external',input,409)
 assert.equal((await api('desk')).apps.length,2)
 await api('delete',{confirm:'DELETE'})
 assert.equal(d.prepare('SELECT count(*) n FROM tracker_notes').get().n,0)
})
