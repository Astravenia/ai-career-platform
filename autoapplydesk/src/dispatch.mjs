import {dataTrack,trackTitle} from '../public/match.mjs'
import {BeforeClick} from './declarations.mjs'
import {waitingNotice} from '../public/privacy-options.mjs'
import {liveGate,liveArgs} from './postings.mjs'
import {identity,sourceDate,DAY,AUTO_DAYS,MAX_DAYS} from '../public/freshness.mjs'
import {exec,one,all,hash,newMatch} from './queue.mjs'
import {plan} from './forms.mjs'
import {deliver} from './browser.mjs'
import {policy,permitted,supported} from '../public/policy.mjs'
export {supported}
const requireIt=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{status:409})}
const notes={
 budget:'Daily service browser limit reached. No final click attempted. Review manually.',
 declaration:'Review a declaration shown by the employer before submitting.',
 stale:'Posting time cannot be confirmed inside the application window. Check the employer page.',
 changed:'This opening or form has changed. Check the employer page.',
 closed:'Opening unavailable. Check whether the employer closed this role.',
 feed:'The job form is unavailable. Try the employer page.',
 selection:'A choice could not be matched exactly. Please complete it yourself.',
 paused:'Permission was paused or changed. Nothing was submitted.',
 verification:'Employer verification required. Complete this on the employer site.',
 unverified:'One or more fields could not be verified. Finish the form yourself.',
 ashbyQuestion:'Review additional questions or choices on the Ashby application.',
 ashbyProfile:'Check missing required profile details on the Ashby application.',
 layout:'Unsupported form. Finish the form on the employer site.',
 timeout:'The form timed out before submission. Review it on the employer site.'
}
// Retry only public form reads. No retry after uploading a file or starting a submission.
export async function preflight(prepare,job,p,answers,sleep=ms=>new Promise(r=>setTimeout(r,ms))){
 for(let i=0;i<3;i++){
  try{return await prepare(job,p,answers)}
  catch(e){
   if(i===2||!(e.message==='feed'||e.name==='TimeoutError'||e.name==='TypeError'&&/fetch|network/i.test(e.message)))throw e
   await sleep(400*2**i)
  }
 }
}
const getApp=(db,uid,id)=>one(db,"SELECT * FROM applications WHERE uid=? AND id=? AND channel IN ('greenhouse','ashby','lever')",uid,id)
const linked=(db,id,email)=>one(db,"SELECT m.uid FROM mailbox m JOIN identity i ON m.uid=i.uid WHERE m.uid=? AND m.email=? AND m.state='linked'",id,email)
export async function disable(db,id,bump=false){
 await db.batch([...(bump?[db.prepare('UPDATE accounts SET revision=revision+1 WHERE id=?').bind(id)]:[]),db.prepare('DELETE FROM permits WHERE uid=?').bind(id),
  db.prepare("UPDATE applications SET status='review',detail='Permission paused before submission.' WHERE uid=? AND status IN ('queued','filling')").bind(id),
  db.prepare("DELETE FROM dispatches WHERE uid=? AND stage IN ('queued','filling')").bind(id)])
}
export async function handleApply(env,a,b,path){
 const db=env.DB,id=a.id,p=JSON.parse(a.prefs),now=Date.now()
 if(path==='/api/pause'){await disable(db,id,true);return {ok:true}}
 requireIt(p&&a.current_pdf&&a.revision===b.revision,'Save your preferences, then refresh this workspace.')
 requireIt(!p.searchOnly||path==='/api/filters','Complete your application profile before requesting an employer form check or submission.')
 if(path==='/api/analyst-duties'){
  // Extend only role matching on the selected active grant. Pin its dates,
  // PDF, company snapshot and daily cap without re-authorizing prior records.
  const broad=b.scope==='data-track'
  if(broad)requireIt(b.accept===true&&p.filters&&!p.filters.dataTrack&&typeof b.allowUndated==='boolean'&&dataTrack({...p,filters:{dataTrack:true}}),'Check the active graduate data track and its date preference.')
  else requireIt(b.accept===true&&b.scope==='analyst-duties'&&p.roles.includes('Data Analyst')&&p.filters&&!p.filters.analystDuties&&!p.analystSpecialties,'Check the current Data Analyst preferences.')
  const token=crypto.randomUUID(),next=JSON.stringify({...p,filters:{...p.filters,...(broad?{dataTrack:true,allowUndated:b.allowUndated}:{analystDuties:true}),token}})
  const result=await db.batch([
   db.prepare("UPDATE accounts SET prefs=?,revision=revision+1,last_run=0 WHERE id=? AND revision=? AND current_pdf=? AND enabled=1 AND lease_until<? AND EXISTS(SELECT 1 FROM permits WHERE uid=? AND revision=? AND pdf=? AND since=? AND expires=? AND expires>?) AND NOT EXISTS(SELECT 1 FROM dispatches WHERE uid=? AND stage IN ('queued','filling','sending')) AND EXISTS(SELECT 1 FROM mailbox WHERE uid=? AND state='linked' AND email=?)")
    .bind(next,id,a.revision,a.current_pdf,now,id,a.revision,a.current_pdf,b.since||0,b.expires||0,now,id,id,p.email),
   db.prepare("UPDATE permits SET revision=revision+1 WHERE uid=? AND revision=? AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND revision=? AND json_extract(prefs,'$.filters.token')=?)")
    .bind(id,a.revision,id,a.revision+1,token)])
  requireIt(result.every(x=>x.meta.changes===1),'Wait for pending checks, then refresh your workspace and verify the active grant.')
  return {ok:true}
 }
 if(path==='/api/permit'||path==='/api/filters'){
  const start=path==='/api/permit'
  const days=b.days??7
  requireIt([7,30,90].includes(days),'Choose 7, 30 or 90 days.')
  let rules
  try{rules=policy(b.filters)}catch(err){requireIt(false,err.message)}
  if(rules.dataTrack)requireIt(dataTrack({...p,filters:rules}),'Select a graduate data role in Settings first.')
  if(rules.analystDuties)requireIt(p.roles.includes('Data Analyst')&&!p.analystSpecialties,'Choose duty matching or the broader title list in Settings.')
  const firms=permitted(rules)
  if(start){
   requireIt(env.BROWSER&&b.accept===true&&b.scope==='all-supported'&&firms.length,'Check your automatic application settings.')
   requireIt(JSON.stringify(b.companies)===JSON.stringify(firms),'The available companies changed. Refresh and review the list.')
   requireIt(p.first&&p.last&&p.phone&&p.work==='yes'&&await linked(db,id,p.email),'Add your name and US phone and connect the matching Gmail account first.')
  }
  // Lock the displayed version and the exact list accepted on this device.
  const token=crypto.randomUUID()
  const next=JSON.stringify({...p,filters:{...rules,token}})
  const changes=[db.prepare("UPDATE accounts SET prefs=?,revision=revision+1,last_run=0,enabled=CASE WHEN ? THEN 1 ELSE enabled END WHERE id=? AND revision=? AND current_pdf=? AND NOT EXISTS (SELECT 1 FROM permits WHERE uid=? AND expires>?) AND NOT EXISTS (SELECT 1 FROM dispatches WHERE uid=? AND stage IN ('queued','filling','sending')) AND (?=0 OR EXISTS(SELECT 1 FROM mailbox WHERE uid=? AND email=? AND state='linked'))")
   .bind(next,+start,id,a.revision,a.current_pdf,id,now,id,+start,id,p.email)]
  if(start)changes.push(db.prepare("INSERT OR REPLACE INTO permits SELECT id,revision,current_pdf,?,?,?,? FROM accounts WHERE id=? AND revision=? AND json_extract(prefs,'$.filters.token')=?")
   .bind(JSON.stringify(firms),now,now+days*DAY,rules.limit,id,a.revision+1,token))
  const result=await db.batch(changes)
  requireIt(result.every(r=>r.meta.changes===1),'Refresh your workspace and pause active or pending applications before changing these settings.')
  return {ok:true}
 }
 const j=await getApp(db,id,b.id)
 requireIt(j&&j.status==='review'&&j.pdf===a.current_pdf,'Select the original PDF for this record or check the current status.')
 requireIt(!p.filters?.excluded.includes(j.company),'This employer is excluded in your company preferences.')
 const live=await one(db,"SELECT 1 FROM applications j WHERE j.id=? AND j.uid=? AND "+liveGate(false),j.id,id,...liveArgs(false,now))
 requireIt(live,'This role is no longer current or already has an application. Review its history.')
 const extras=b.answers||{}
 let form
 try{form=await plan(j,p,extras)}catch(e){requireIt(false,notes[e.message]||notes.feed)}
 if(path==='/api/prepare'){
  if(b.refreshReason===true){
   // Only revise the explanation of a stopped check. No dispatch, status,
   // receipt, approval, notice or attempt timestamp can change here.
   const detail=form.manual[0]
   if(detail&&j.detail!==waitingNotice&&detail!==j.detail){
    await exec(db,"UPDATE applications SET detail=? WHERE id=? AND uid=? AND pdf=? AND status='review' AND detail=? AND EXISTS(SELECT 1 FROM dispatches WHERE app=? AND uid=? AND stage='review') AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND revision=?)",detail,j.id,id,j.pdf,j.detail,j.id,id,id,a.revision)
   }
   return {checked:true}
  }
  return form
 }
 requireIt(path==='/api/queue'&&env.BROWSER&&b.accept===true&&form.ready&&b.signature===form.signature&&supported.includes(j.company)&&await linked(db,id,p.email),'Check your Gmail address, answers, authorization and the latest form.')
 const answers=Object.fromEntries(form.fields.filter(f=>f.source==='answer').map(f=>[f.name,f.value]))
 await exec(db,"DELETE FROM dispatches WHERE app=? AND uid=? AND stage='review'",j.id,id)
 const r=await db.batch([db.prepare("INSERT OR IGNORE INTO dispatches SELECT id,uid,?,'queued',?,?,?,'single' FROM applications WHERE uid=? AND id=? AND status='review' AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND revision=?)").bind(a.revision,now,JSON.stringify(answers),form.signature,id,j.id,id,a.revision),
  db.prepare("UPDATE applications SET status='queued',detail='Approved for one cloud attempt.',updated=? WHERE id=? AND uid=? AND status='review' AND EXISTS(SELECT 1 FROM dispatches WHERE app=? AND stamp=?)").bind(now,j.id,id,j.id,now)])
 requireIt(r[0].meta.changes&&r[1].meta.changes,'This application has already been handled.')
 return {ok:true}
}
const allowance="SELECT 1 FROM permits p JOIN accounts a ON p.uid=a.id JOIN applications j ON j.uid=p.uid JOIN mailbox m ON m.uid=a.id WHERE j.id=? AND p.uid=? AND p.revision=a.revision AND a.enabled=1 AND p.pdf=j.pdf AND a.current_pdf=p.pdf AND p.expires>? AND j.created>=p.since AND m.state='linked' AND m.email=json_extract(a.prefs,'$.email') AND NOT EXISTS (SELECT 1 FROM json_each(a.prefs,'$.filters.excluded') WHERE value=j.company) AND j.company IN (SELECT value FROM json_each(p.companies)) AND (SELECT count(*) FROM dispatches d WHERE d.uid=p.uid AND d.mode='schedule' AND d.stage IN ('sending','submitted','uncertain') AND d.stamp>=?)<p.limit_n"
const day=t=>Math.floor(t/DAY)*DAY
async function enqueue(db,now,owner){
 const row=await one(db,"SELECT j.id,j.uid,a.revision FROM applications j JOIN posting_meta pm ON pm.id=j.job JOIN permits p ON p.uid=j.uid JOIN accounts a ON a.id=j.uid WHERE (? IS NULL OR j.uid=?) AND j.channel IN ('greenhouse','ashby','lever') AND j.detail=? AND j.created>=p.since AND j.created>=? AND NOT EXISTS (SELECT 1 FROM json_each(a.prefs,'$.filters.excluded') WHERE value=j.company) AND j.company IN (SELECT value FROM json_each(p.companies)) AND j.status='review' AND a.enabled=1 AND j.pdf=p.pdf AND a.revision=p.revision AND p.expires>? AND NOT EXISTS (SELECT 1 FROM dispatches WHERE app=j.id) AND (SELECT COUNT(*) FROM dispatches WHERE uid=j.uid AND mode='schedule' AND stage IN ('sending','submitted','uncertain') AND stamp>=?)<p.limit_n AND "+liveGate(true)+" ORDER BY CASE WHEN pm.published IS NULL THEN 3 WHEN pm.published>? THEN 0 WHEN pm.published>? THEN 1 ELSE 2 END, EXISTS(SELECT 1 FROM json_each(a.prefs,'$.filters.priority') WHERE value=j.company) DESC,j.score DESC,pm.published DESC,j.created LIMIT 1",owner,owner,newMatch,now-DAY,now,day(now),...liveArgs(true,now),now-DAY,now-3*DAY)
 if(!row||!await one(db,allowance,row.id,row.uid,now,day(now)))return
 await db.batch([db.prepare("INSERT OR IGNORE INTO dispatches SELECT id,uid,?,'queued',?,'{}',NULL,'schedule' FROM applications WHERE id=? AND status='review' AND detail=?").bind(row.revision,now,row.id,newMatch),
 db.prepare("UPDATE applications SET status='queued',detail='Authorized scheduled application.' WHERE id=? AND status='review' AND EXISTS(SELECT 1 FROM dispatches WHERE app=? AND stage='queued')").bind(row.id,row.id)])
}
export async function dispatch(env,{prepare=plan,submit=deliver,owner=null,swept=false}={}){
 const db=env.DB,now=Date.now()
 if(!env.BROWSER)return
 if(!swept)await sweep(db,now)
 await enqueue(db,now,owner)
 const task=await db.prepare("UPDATE dispatches SET stage='filling',stamp=? WHERE app=(SELECT app FROM dispatches WHERE stage='queued' AND (? IS NULL OR uid=?) ORDER BY stamp LIMIT 1) AND stage='queued' RETURNING *").bind(now,owner,owner).first()
 if(!task)return
 const {uid,app,rev,mode}=task
 const j=await getApp(db,uid,app),a=await one(db,'SELECT * FROM accounts WHERE id=?',uid)
 if(!j||!a)return
 const p=JSON.parse(a.prefs)
 const moved=await exec(db,"UPDATE applications SET status='filling',detail='Checking current form and authorization.' WHERE id=? AND uid=? AND status='queued'",app,uid)
 if(!moved.meta.changes)return
 const gate="SELECT 1 FROM dispatches d JOIN applications j ON j.id=d.app JOIN accounts a ON a.id=j.uid JOIN mailbox m ON a.id=m.uid WHERE d.app=? AND d.uid=? AND d.stamp=? AND d.stage='filling' AND j.status='filling' AND a.revision=d.rev AND j.pdf=a.current_pdf AND NOT EXISTS (SELECT 1 FROM json_each(a.prefs,'$.filters.excluded') WHERE value=j.company) AND m.state='linked' AND m.email=json_extract(a.prefs,'$.email') AND "+liveGate(mode==='schedule')+(mode==='schedule'?' AND EXISTS('+allowance+')':'')
 const args=()=>[app,uid,now,...liveArgs(mode==='schedule',Date.now()),...(mode==='schedule'?[app,uid,Date.now(),day(Date.now())]:[])]
 const guard=()=>one(db,gate,...args())
 let attempted=false,taskCommit=now,started=false
 async function commit(){
  if(started)return false
  started=true
  const t=Date.now()
  const r=await db.batch([db.prepare("UPDATE dispatches SET stage='sending',stamp=?,answers=NULL WHERE app=? AND EXISTS("+gate+")").bind(t,app,...args()),
   db.prepare("UPDATE applications SET status='sending',updated=?,detail='Waiting for employer response.' WHERE id=? AND uid=? AND status='filling' AND EXISTS(SELECT 1 FROM dispatches WHERE app=? AND stage='sending' AND stamp=?)").bind(t,app,uid,app,t)])
  attempted=!!(r[0].meta.changes&&r[1].meta.changes)
  if(attempted)taskCommit=t
  return attempted
 }
 let status='review',detail=''
 try{
  if(now-task.stamp>DAY||rev!==a.revision||!supported.includes(j.company)||!await guard())throw Error('paused')
  const f=await preflight(prepare,j,p,JSON.parse(task.answers))
  if(mode==='schedule'&&j.channel==='lever'&&!f.source)throw Error('stale')
  if(mode==='schedule'&&p.filters?.allowUndated&&!f.source)throw Error('stale')
  if(f.source){
   const meta=await one(db,'SELECT * FROM posting_meta WHERE id=?',j.job)
   const src=identity(f.source),published=sourceDate(f.source.first_published)
   if(!meta||src.opening&&meta.opening&&src.opening!==meta.opening||src.req&&meta.req&&src.req!==meta.req)throw Error('changed')
   if(mode==='schedule'&&j.channel==='lever'&&published!==meta.published)throw Error('stale')
   const fallback=f.source.undated===true&&f.source.first_published==null&&meta.published==null&&!meta.dated&&
    p.filters?.allowUndated===true&&dataTrack(p)&&trackTitle(j.title)
   if(mode==='schedule'&&!published&&!fallback||published&&published<=Date.now()-(mode==='schedule'?AUTO_DAYS:MAX_DAYS)*DAY)throw Error('stale')
  }
  if(task.signature&&task.signature!==f.signature)throw Error('changed')
  if(!f.ready){
   const missing=f.fields.filter(x=>x.required&&!x.value)
   const group=mode==='schedule'&&!f.manual.length&&missing.length===1&&missing[0].notice===f.board&&missing[0].canGroup
   detail=group?waitingNotice:f.manual[0]||(missing.length?'Review '+missing.length+' required answer(s) — '+missing[0].label.slice(0,95):'Review the employer form.')
  }
  else{
   const file=await one(db,'SELECT body,sha FROM pdfs WHERE id=? AND uid=?',j.pdf,uid)
   const bytes=new Uint8Array(file.body)
   if(await hash(bytes)!==file.sha||!await guard())throw Error('paused')
   const result=await submit(env,f,j.title,bytes,guard,commit,uid)
   if(!attempted||result!=='submitted')throw Error('unknown')
   status='submitted';detail='Employer site displayed a submission confirmation. Waiting for a matching email.'
  }
 }catch(e){
  if(attempted&&!(e instanceof BeforeClick)){status='uncertain';detail='The final click may have been sent. No automatic retries. Check your email or employer portal.'}
  else detail=notes[e.message]||'Could not verify the form before submission. Review directly.'
 }
 const stage=attempted?'sending':'filling',end=Date.now()
 // Never finalize a replacement reservation or a swept task. Both writes
 // must refer to the exact stamp acquired by this worker.
 const done=await db.batch([
  db.prepare('UPDATE applications SET status=?,detail=?,updated=? WHERE uid=? AND id=? AND status=? AND EXISTS (SELECT 1 FROM dispatches WHERE app=? AND uid=? AND stage=? AND rev=? AND stamp=?)').bind(status,detail,end,uid,app,stage,app,uid,stage,rev,taskCommit),
  db.prepare('UPDATE dispatches SET stage=?,answers=NULL,stamp=? WHERE app=? AND uid=? AND stage=? AND rev=? AND stamp=? AND EXISTS(SELECT 1 FROM applications WHERE id=? AND uid=? AND status=? AND updated=?)').bind(status,attempted?taskCommit:end,app,uid,stage,rev,taskCommit,app,uid,status,end)
 ])
 if(!done[0].meta.changes||!done[1].meta.changes)return
 if(mode==='schedule'&&status==='review')await exec(db,'UPDATE accounts SET last_run=0 WHERE id=? AND revision=? AND enabled=1',uid,rev)
 return status
}


async function sweep(db,now){
 await db.batch([
 db.prepare("UPDATE applications SET status='uncertain',detail='No definitive response. Check before applying again.' WHERE status='sending' AND id IN (SELECT app FROM dispatches WHERE stage='sending' AND stamp<?)").bind(now-150000),
 db.prepare("UPDATE dispatches SET stage='uncertain',answers=NULL WHERE stage='sending' AND stamp<?").bind(now-150000),
 db.prepare("UPDATE applications SET status='review',detail='No final click attempted. Refresh to review.' WHERE status='filling' AND id IN (SELECT app FROM dispatches WHERE stage='filling' AND stamp<?)").bind(now-150000),
 db.prepare("DELETE FROM dispatches WHERE stage='filling' AND stamp<?").bind(now-150000)])

}

export async function drain(env,run=dispatch,publish=null){
 if(!env.BROWSER)return
 const db=env.DB,now=Date.now()
 await sweep(db,now)
 // Round robin across owners. A stalled form cannot monopolize the next tick.
 const ready=await all(db,"SELECT q.uid FROM (SELECT uid FROM dispatches WHERE stage='queued' UNION SELECT p.uid FROM permits p JOIN accounts a ON p.uid=a.id JOIN mailbox m ON m.uid=a.id WHERE p.expires>? AND p.revision=a.revision AND a.enabled=1 AND m.state='linked' AND m.email=json_extract(a.prefs,'$.email') AND EXISTS(SELECT 1 FROM applications j WHERE j.uid=p.uid AND j.status='review' AND j.detail=? AND j.created>=p.since AND j.created>=? AND j.pdf=p.pdf AND j.company IN(SELECT value FROM json_each(p.companies)) AND NOT EXISTS(SELECT 1 FROM dispatches d WHERE d.app=j.id) AND "+liveGate(true)+") AND (SELECT count(*) FROM dispatches d WHERE d.uid=p.uid AND d.mode='schedule' AND d.stage IN ('sending','submitted','uncertain') AND d.stamp>=?)<p.limit_n) q LEFT JOIN diagnostics x ON x.id='turn:'||q.uid WHERE NOT EXISTS(SELECT 1 FROM dispatches d WHERE d.uid=q.uid AND d.stage IN ('filling','sending')) ORDER BY coalesce(x.stamp,0),q.uid LIMIT ?",now,newMatch,now-DAY,...liveArgs(true,now),day(now),publish?48:6)
 await exec(db,"DELETE FROM diagnostics WHERE kind IN ('turn','task','meter') AND stamp<?",now-7*DAY)
 if(publish)return publish(ready.map(x=>x.uid))
 const work=async()=>{while(ready.length){
  const {uid}=ready.shift()
  try{await runTurn(env,uid,run,now)}catch{console.warn('Isolated application run incomplete')}
 }}
 await Promise.all([work(),work(),work()])
}
export async function runTurn(env,uid,run=dispatch,now=Date.now()){
 if(env.TASKS&&await one(env.DB,'SELECT 1 FROM meta WHERE k=? AND v>=?','ops:'+Math.floor(now/DAY)+':launches',Number(env.BROWSER_STARTS_DAY)||500))return
 const turn=await exec(env.DB,"INSERT INTO diagnostics(id,kind,stamp,detail) VALUES(?,'turn',?,'') ON CONFLICT(id) DO UPDATE SET stamp=excluded.stamp WHERE stamp<?",'turn:'+uid,now,now-50000)
 if(!turn.meta.changes)return
 for(let i=0;i<4;i++)if(await run(env,{owner:uid,swept:true})!=='review')break
}
