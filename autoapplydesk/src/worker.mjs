import {saveNote,addExternal} from './tracker.mjs'
import {inventory} from './inventory.mjs'
import {sendTasks,consume,operations,isAdmin,init21} from './tasks.mjs'
import {readiness,outage} from './health.mjs'
import {analyze} from './descriptions.mjs'
import {access} from './access.mjs'
import {pendingHandoff,candidates,ensureCandidates,claim,scoped,transfer,prior} from './candidates.mjs'
import {supported,disable,handleApply,drain} from './dispatch.mjs';
import {diagnostics} from './browser.mjs';
import {origin,preview,startGoogle,finishGoogle,disconnect,syncMail} from './google.mjs';
import {resumeFiles,tick,exec,one,all,hash,matches,record,processAccount,uuid} from './queue.mjs';
import {provider,validJobKey,sources} from '../public/catalog.mjs'
import {roles,skills} from '../public/match.mjs';
const stamp=()=>Date.now(),token=()=>uuid().replaceAll('-','')+uuid().replaceAll('-','');
function check(v,msg='Invalid request',status=400){if(!v)throw Object.assign(new Error(msg),{status})}
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
const cookie=(name,key,ttl)=>name+'='+key+'; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age='+ttl;
const getCookie=(r,name)=>(r.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';
const trim=(x,len)=>typeof x==='string'?x.trim().slice(0,len):'';
import {noticeGroups,confirmGroup} from './notice-inbox.mjs'
import {waitingNotice} from '../public/privacy-options.mjs'
import {preferences} from '../public/privacy-options.mjs'
import {savedAnswers,sponsorAnswer} from '../public/answers.mjs'
import {recordNotices,noticeVersion} from './notices.mjs'
function prefs(v,quick=false){
 v={...v,sponsor:sponsorAnswer(v)}
 const p={name:trim(v.name,55),email:trim(v.email,180).toLowerCase(),city:trim(v.city,50),roles:roles.filter(s=>Array.isArray(v.roles)&&v.roles.includes(s)),daily:Number(v.daily),test:v.test===true};
 check(p.name&&/^[^\s@]+@[^@\s]+\.[^@\s]+$/.test(p.email)&&p.roles.length&&p.roles.length<=4&&Number.isInteger(p.daily)&&p.daily>0&&p.daily<=20,'Check your name, email, job titles and daily limit.');
 for(const [k,values] of Object.entries({work:['yes','no'],sponsor:['yes','no'],remote:['any','only','office'],level:['intern','graduate','experienced']})){
  if(quick&&['work','sponsor'].includes(k)){p[k]='';continue}
  check(values.includes(v[k]),'Complete all required answers.');p[k]=v[k]
 }
 for(const k of ['first','last','home','linkedin','phone','employer','jobTitle'])p[k]=trim(v[k],k==='linkedin'?220:95);
 p.locatedUS=['yes','no'].includes(v.locatedUS)?v.locatedUS:'';
 if(p.linkedin)check(/^https:\/\/(www\.)?linkedin\.com\/in\/[a-z0-9_%.-]+\/?$/i.test(p.linkedin),'Enter a LinkedIn profile URL or leave it blank.');
 if(p.phone){
  check(/^[\d ()+.-]+$/.test(p.phone),'Enter a valid US phone number.');
  p.phone=p.phone.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
  check(/^[2-9]\d{2}[2-9]\d{6}$/.test(p.phone),'Enter your 10-digit US telephone number.');
 }
 p.degree=['school','bachelor','master','phd'].includes(v.degree)?v.degree:'unspecified';
 if(quick){
  check(p.first&&p.last,'Enter your first and last name.')
  p.test=false;p.privacyOptions=preferences({})
  try{return {...p,...savedAnswers({github:v.github,schoolName:v.schoolName,studyField:v.studyField,graduation:v.graduation,portfolio:v.portfolio,postal:v.postal})}}catch(e){check(false,e.message)}
 }
 p.privacyOptions=preferences(v.privacyOptions||{})
 try{Object.assign(p,savedAnswers(v))}catch(e){check(false,e.message)}
 return p
}
async function login(db,id,redirect=false){
 const key=token();
 await exec(db,'INSERT INTO sessions VALUES(?,?,?)',await hash(key),id,stamp()+604800000);
 const headers={'Set-Cookie':cookie('__Host-desk',key,604800)};
 if(redirect)return new Response(null,{status:303,headers:{...headers,Location:'/desk','Cache-Control':'no-store'}});
 return json({ok:true},200,headers)
}
function failure(e){
 const s=String(e?.message||'')+' '+String(e?.cause?.message||'')
 for(const [name,re] of Object.entries({
 'daily writes':/daily.*writ|rows written.*(daily|today|free plan|per day)/i,'daily reads':/daily.*(read|row)|rows read.*(daily|today|free plan|per day)|free (plan|tier).*rows read/i,'read allowance':/rows read|read limit|read quota/i,'write allowance':/rows written|write limit|write quota/i,
 'daily allowance':/daily|free tier|quota|exceeded.*limit/i,'worker capacity':/subrequest|CPU|resource limit/i,
 'duration':/timeout|timed out|took too long/i,'busy':/busy|overload|rate limit/i,'size':/too large|too big|length|too many parameters/i,
 'storage query':/SQLITE|D1_ERROR/i,'connection':/network|fetch|internal error/i
 }))if(re.test(s))return name
 return 'service error'
}
async function api(r,env){
 const db=env.DB,u=new URL(r.url),post=r.method==='POST',now=stamp();
 let path=u.pathname
 const scope=path.match(/^\/api\/c\/([0-9a-f-]{36})\/(.+)$/)
 check(post||r.method==='GET','Method not allowed',405);
 if(post){
  check(r.headers.get('Origin')===u.origin&&r.headers.get('X-Desk')==='1','Invalid origin',403);
  const n=Number(r.headers.get('content-length'));
  check(n>0&&n<=(path==='/api/pdf'||scope?.[2]==='pdf'?1500000:path==='/api/permit'?500000:path==='/api/filters'||scope?.[2]==='filters'?120000:12000),'Please use a file up to 1.5 MB.',413)
 }
 const google=!!(env.GOOGLE_ID&&env.GOOGLE_SECRET&&env.MAIL_KEY&&(env.BETA_USERS||env.ADMIN_HASH||env.SIGNUP==='open')&&[origin,preview].includes(u.origin));
 const sid=await hash(getCookie(r,'__Host-desk'));
 if(!post&&path==='/api/health'){
  const rows=await all(db,"SELECT k,v FROM meta WHERE k IN ('tick','dispatch-tick','probe-tick')")
  const state=readiness(rows,now,!!env.TASKS)
  return json(state,state.status==='ok'?200:503,{'Cache-Control':'public, max-age=60'})
 }
 if(!post&&path==='/api/coverage'){
  // Only public board totals. No profile, view, or application data.
  await init21(db)
  const cache=globalThis.caches?.default
  const cacheKey=new Request(u.origin+'/api/coverage?schema=24a')
  const cached=await cache?.match(cacheKey)
  if(cached)return cached
  const metric=async(label,op)=>{
   try{return await op()}
   catch(e){if(outage(failure(e),now))throw e;throw Object.assign(Error('Live statistics unavailable ('+label+' · '+failure(e)+').'),{status:503})}
  }
  const health=await metric('scheduler',()=>one(db,"SELECT (SELECT v FROM meta WHERE k='tick') tick,(SELECT v FROM meta WHERE k='initial-015') initial,(SELECT v FROM meta WHERE k='boards-count') refreshed,(SELECT v FROM meta WHERE k='boards-at') refreshedAt"))
  const summary=await metric('inventory',()=>inventory(db,now,true))
  const channels={},formChecks={}
  const ready=new Set(supported)
  for(const [k,name] of Object.entries(sources)){
   const v=provider(k)
   channels[v]=(channels[v]||0)+1
   if(ready.has(name))formChecks[v]=(formChecks[v]||0)+1
  }
  if(!health.refreshedAt||health.refreshedAt<now-3600000)health.refreshed=null
  const prefix='supply22:'+Math.floor(now/86400000)+':'
  const activity=await all(db,"SELECT k,v FROM meta WHERE k IN (?,?,?,'supply22-run')",prefix+'refreshed',prefix+'checked',prefix+'positive')
  const supply=Object.fromEntries(activity.map(row=>[row.k==='supply22-run'?'at':row.k.slice(prefix.length),row.v]))
  const response=json({supply,version:'0.24.0',boards:Object.keys(sources).length,channels,formChecks,compatible:supported.length,...summary,...health},200,{'Cache-Control':'public, max-age=180'})
  if(cache)await cache.put(cacheKey,response.clone()).catch(()=>{})
  return response
 }
 if(!post&&path==='/api/config')return json({google,open:env.SIGNUP==='open'});
 async function start(uid=null,draft=null){
  check(google,'Please use the main workspace to sign in.');
  const flow=await startGoogle(env,uid,uid||draft?sid:null,u.origin,draft);
  return json({url:flow.url},200,{'Set-Cookie':cookie('__Host-flow',flow.state,600)})
 }
 if(post&&path==='/api/login'){
  const b=await r.json();
  if(b.google)return start();
  const account=await one(db,'SELECT id FROM accounts WHERE login_hash=?',await hash(trim(b.key,128)));
  check(account,'Check your private access key.',401);
  return login(db,account.id)
 }
 if(!post&&path==='/api/callback'&&google){
  let result;
  try{result=await finishGoogle(env,u,getCookie(r,'__Host-flow'),sid)}catch(e){
   const reason=/^(expired|invalid_client|invalid_request|unauthorized_client|redirect_uri_mismatch|(identity|gmail|token)_http_\d{3})$/.test(e.message)?e.message:e.message.startsWith('D1')?'storage':e.name==='TypeError'?'transport':'exchange'
   await exec(db,"INSERT OR REPLACE INTO diagnostics VALUES('last_oauth','auth',?,?)",Date.now(),reason)
   result={error:'exchange'}
  }
  const res=result.login?await login(db,result.login,true):new Response(null,{status:303,headers:{Location:'/desk?auth='+(result.mail?'linked':result.error),'Cache-Control':'private, no-store'}});
  if(result.handoff)res.headers.append('Set-Cookie',cookie('__Host-take',result.handoff,600))
  res.headers.append('Set-Cookie',cookie('__Host-flow','',0));res.headers.set('Referrer-Policy','no-referrer');return res
 }
 let a=await one(db,'SELECT a.* FROM sessions s JOIN accounts a ON s.uid=a.id WHERE s.id=? AND s.expires>?',sid,now);
 check(a,'Sign in to your workspace.',401);
 const owner=a.id
 const context=await hash('workspace:'+sid+':'+(scope?.[1]||owner))
 if(post&&r.headers.has('X-Workspace'))check(r.headers.get('X-Workspace')===context,'Your active account changed. Reload before saving.',409)
 if(path==='/api/operations')return json(await operations(env,owner,post?await r.json():null,now))
 if(post&&path==='/api/outcomes'){
  await init21(db)
  const b=await r.json()
  check(typeof b.enabled==='boolean','Choose whether to track updates.')
  await db.batch([db.prepare('INSERT OR REPLACE INTO mail_options(uid,enabled) VALUES(?,?)').bind(owner,+b.enabled),db.prepare('UPDATE mailbox SET checked=0 WHERE uid=?').bind(owner)])
  return json({ok:true})
 }
 if(path==='/api/candidates')return json(await candidates(db,owner,post?(await r.json()||{}):null,now))
 const take=getCookie(r,'__Host-take')
 if(post&&path==='/api/claim'){
  const b=await r.json()
  if(b.sameDevice===true)b.code=take
  return json(await claim(db,owner,b,now),200,{'Set-Cookie':cookie('__Host-take','',0)})
 }
 let managed=null
 if(scope){
  managed=await scoped(db,owner,scope[1],scope[2],post)
  a=await one(db,'SELECT * FROM accounts WHERE id=?',scope[1])
  check(a,'Candidate unavailable',404)
  path='/api/'+scope[2]
 }
 const id=a.id;
 if(!managed&&post&&path==='/api/access')return json(await access(db,id,await r.json(),now))
 if(managed&&post&&path==='/api/candidate-login'){
  check(!managed.expires||managed.expires<=now,'Revoke the current handoff code or wait for it to expire.',409)
  return start(null,id)
 }
 if(post&&path==='/api/mail/start')return start(id);
 if(post&&path==='/api/mail/disconnect'){await init21(db);await exec(db,'DELETE FROM mail_options WHERE uid=?',id);await disable(db,id);return json({revoked:await disconnect(env,id)})}
 if(post&&path==='/api/mail/check'){await syncMail(env,id,true);return json({ok:true})}
 if(post&&path==='/api/logout'){
  await exec(db,'DELETE FROM sessions WHERE id=?',sid);
  return json({ok:true},200,{'Set-Cookie':cookie('__Host-desk','',0)})
 }
 if(!post&&path==='/api/notice')return json({version:await noticeVersion(u.searchParams.get('board'))})
 if(!post&&path==='/api/desk'){
  await init21(db)
  const browse=u.searchParams.get('browse')==='1'
  const files=await resumeFiles(db,id)
  const [apps,log,meta,recs]=await Promise.all([
   all(db,'SELECT n.note,n.follow_up AS followUp,n.version AS noteVersion,a.id,a.job,a.pdf,a.company,a.title,a.location,a.url,a.score,a.status,a.channel,a.detail,a.receipt,a.created,a.updated,m.published,m.edited,m.dated,m.first_seen,d.stage,d.mode,d.stamp AS dispatchAt,r.at AS receiptAt,e.kind AS outcome,e.at AS outcomeAt FROM applications a LEFT JOIN tracker_notes n ON n.app=a.id LEFT JOIN mail_events e ON e.app=a.id AND e.uid=a.uid AND e.at=(SELECT max(x.at) FROM mail_events x WHERE x.app=a.id) AND e.kind=(SELECT x.kind FROM mail_events x WHERE x.app=a.id ORDER BY at DESC,kind LIMIT 1) LEFT JOIN posting_meta m ON m.id=a.job LEFT JOIN dispatches d ON d.app=a.id LEFT JOIN receipts r ON r.app=a.id WHERE a.uid=? ORDER BY a.created DESC',id),
   all(db,'SELECT at,trigger,summary FROM runs WHERE uid=? ORDER BY at DESC LIMIT 8',id),
   all(db,"SELECT k,v FROM meta WHERE k IN ('tick','boards-count','boards-at','dispatch-tick')"),matches(db,a,browse?'all':'suggested',files)
  ]);
  const identity=await one(db,'SELECT email FROM identity WHERE uid=?',id), mailbox=await one(db,'SELECT email,connected,checked,total,state FROM mailbox WHERE uid=?',id);
  const permit=await one(db,'SELECT companies,since,expires,limit_n FROM permits WHERE uid=? AND expires>? AND revision=? AND pdf=?',id,now,a.revision,a.current_pdf);
  const noticeInbox=permit&&apps.some(j=>j.detail===waitingNotice&&j.status==='review')?await noticeGroups(db,a,now):{}
  const incoming=managed?null:await pendingHandoff(db,id,take,now)
  const admin=!managed&&await isAdmin(env,id)
  const track=!managed&&!!(await one(db,'SELECT enabled FROM mail_options WHERE uid=?',id))?.enabled
  return json({admin,track,incoming,context,managed,noticeInbox,browsing:browse,google:google&&!managed,identity,mailbox,permit,supported:env.BROWSER?supported:[],files,apps,log,meta:Object.fromEntries(meta.map(x=>[x.k,x.v])),recs:recs.filter(j=>!j.shown),previous:recs.filter(j=>j.shown).sort((a,b)=>b.shown-a.shown),profile:JSON.parse(a.prefs),current:a.current_pdf,enabled:!!a.enabled,last:a.last_run,revision:a.revision})
 }
 if(!post&&path.startsWith('/api/pdf/')){
  const f=await one(db,'SELECT body,filename FROM pdfs WHERE uid=? AND id=? AND length(body)>0',id,path.slice(9));
  check(f,'File not found',404);
  return new Response(new Uint8Array(f.body),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="resume.pdf"; filename*=UTF-8\'\''+encodeURIComponent(f.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),'Cache-Control':'private,no-store','Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff'}})
 }
 if(post&&path==='/api/pdf'){
  await init21(db)
  const track=r.headers.get('X-Track')||''
  check(['','DS','MLE','DA','general'].includes(track),'Invalid resume type.')
  const name=trim(decodeURIComponent(r.headers.get('X-Name')||''),128);
  check(/\.pdf$/i.test(name),'Choose a PDF.');
  const data=await r.arrayBuffer(),bytes=new Uint8Array(data);
  const ascii=new TextDecoder('latin1');
  check(bytes.length<=1500000&&ascii.decode(bytes.slice(0,5))==='%PDF-'&&ascii.decode(bytes.slice(-1024)).includes('%%EOF'),'Invalid PDF.');
  const sha=await hash(data),pdf=uuid();
  const detected=skills.filter(s=>(r.headers.get('X-Skills')||'').split('|').includes(s));
  await exec(db,'INSERT OR IGNORE INTO pdfs SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM pdfs WHERE uid=? AND length(body)>0)<10',pdf,id,name,sha,data,now,JSON.stringify(detected),id);
  const f=await one(db,'SELECT id FROM pdfs WHERE uid=? AND sha=?',id,sha);
  check(f,'Ten versions saved. Delete a version to make room.');
  if(track)await assignTrack(db,a,f.id,track)
  else await selectVersion(db,id,f.id)
  return json({id:f.id})
 }
 check(post,'Not found',404);
 const b=await r.json();
 if(path==='/api/resume-track'){
  await init21(db)
  check(b.revision===a.revision&&['DS','MLE','DA','general'].includes(b.track),'Refresh before assigning a resume.',409)
  await assignTrack(db,a,b.id,b.track)
  return json({ok:true})
 }
 if(!managed&&['/api/note','/api/external'].includes(path)){
  await init21(db)
  return json(path==='/api/note'?await saveNote(db,a,b):await addExternal(db,a,b,now))
 }
 if(path==='/api/analyze')return json(await analyze(db,a,b.job))
 if(managed&&path==='/api/transfer')return json(await transfer(db,owner,id,b,now))
 if(managed&&path==='/api/discard'){
  check(b.confirm==='DELETE'&&b.revision===a.revision,'Confirm deletion first.')
  const result=await exec(db,'DELETE FROM accounts WHERE id=? AND revision=? AND EXISTS(SELECT 1 FROM candidate_desks WHERE owner=? AND uid=?)',id,a.revision,owner,id)
  check(result.meta.changes,'Refresh before deleting this draft.',409)
  return json({ok:true})
 }
 if(!managed&&path==='/api/analyst-duties')return json(await handleApply(env,a,b,path))
 if(path==='/api/history')return json(await prior(db,a,b,now))
 if(path==='/api/confirm-notices')return json(await confirmGroup(db,a,b))
 if(['/api/prepare','/api/filters','/api/pause','/api/permit','/api/queue'].includes(path))return json(await handleApply(env,a,b,path));
 if(path==='/api/version')await selectVersion(db,id,b.id);
 else if(path==='/api/remove'){
  check(b.confirm===true&&b.revision===a.revision&&typeof b.id==='string','Confirm deletion of this resume version and refresh if it changed.')
  const current=b.id===a.current_pdf
  const marker='deleted-'+uuid()
  // Clear the bytes and identifying metadata in the same transaction as the pause.
  // Keep only an empty reference when an application still points to this version.
  const batch=[db.prepare("UPDATE pdfs SET filename='Deleted resume',sha=?,body=zeroblob(0),skills='[]' WHERE id=? AND uid=? AND length(body)>0 AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND revision=? AND current_pdf IS ?) AND NOT EXISTS(SELECT 1 FROM applications WHERE uid=? AND pdf=? AND status='sending')")
   .bind(marker,b.id,id,id,a.revision,a.current_pdf,id,b.id)]
  if(!current)batch.push(db.prepare('UPDATE accounts SET revision=revision+1 WHERE id=? AND EXISTS(SELECT 1 FROM pdfs WHERE uid=? AND id=? AND sha=?) AND NOT EXISTS(SELECT 1 FROM permits WHERE uid=?)').bind(id,id,b.id,marker,id))
  if(current){
   const ok=' AND EXISTS(SELECT 1 FROM pdfs WHERE uid=? AND id=? AND sha=?)'
   for(const q of [
    "UPDATE accounts SET enabled=0,current_pdf=NULL,revision=revision+1,last_run=0 WHERE id=?",
    "DELETE FROM permits WHERE uid=?",
    "UPDATE applications SET status='review',detail='Resume deleted before submission.' WHERE uid=? AND status IN ('queued','filling')",
    "DELETE FROM dispatches WHERE uid=? AND stage IN ('queued','filling')"
   ])batch.push(db.prepare(q+ok).bind(id,id,b.id,marker))
  }
  batch.push(db.prepare('DELETE FROM pdfs WHERE id=? AND uid=? AND sha=? AND NOT EXISTS(SELECT 1 FROM applications WHERE pdf=?)').bind(b.id,id,marker,b.id))
  const result=await db.batch(batch)
  check(result[0].meta.changes===1,'Resume unavailable, changed or currently submitting. Refresh and try again.',409)
 }else if(path==='/api/swap'){
  check(a.current_pdf&&a.revision===b.revision,'Select a current resume and refresh first.')
  const chosen=b.pdf||a.current_pdf
  if(b.pdf)check(await one(db,'SELECT 1 FROM pdfs p LEFT JOIN resume_tracks r ON r.pdf=p.id WHERE p.uid=? AND p.id=? AND length(p.body)>0 AND (p.id=? OR r.track IS NOT NULL)',id,chosen,a.current_pdf),'Version not found.',404)
  const change=await exec(db,"UPDATE applications SET pdf=?,detail='Updated resume. Review and approve this application separately.',updated=? WHERE id=? AND uid=? AND status='review' AND channel!='sandbox' AND pdf<>? AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND current_pdf=? AND revision=?) AND NOT EXISTS (SELECT 1 FROM dispatches WHERE app=? AND stage<>'review')",chosen,now,b.id,id,chosen,id,a.current_pdf,a.revision,b.id)
  check(change.meta.changes===1,'Only unsubmitted roles in review can change resume.',409)
 }else if(path==='/api/profile'){
  const quick=b.searchOnly===true
  if(quick)check(!managed&&(!a.prefs||JSON.parse(a.prefs).searchOnly)&&a.current_pdf&&b.revision===a.revision,'Refresh to review your current profile.',409)
  const p=prefs(b,quick)
  if(quick){
   p.searchOnly=true
   if(a.prefs)p.filters=JSON.parse(a.prefs).filters
   const saved=await exec(db,"UPDATE accounts SET prefs=?,revision=revision+1,enabled=?,last_run=0 WHERE id=? AND (prefs IS NULL OR json_type(prefs,'$.searchOnly')='true') AND revision=? AND current_pdf=?",JSON.stringify(p),+(b.schedule===true),id,a.revision,a.current_pdf)
   check(saved.meta.changes===1,'Resume or preferences changed. Refresh first.',409)
   return json({ok:true})
  }
  if(managed){
   check(p.email===managed.email&&p.first===managed.first&&p.last===managed.last&&p.name===managed.first+' '+managed.last,'The candidate name and email must match this desk.',409)
   check(!Object.values(p.privacyOptions).some(Boolean)&&!Object.keys(b).some(k=>k.startsWith('read_')&&b[k]),'Only the candidate can confirm these choices.',403)
   p.test=false
  }
  const previous=JSON.parse(a.prefs||'null')
  p.notices=await recordNotices(previous,p,b)
  const skipped=Object.keys(b).some(k=>k.startsWith('read_')&&b[k]&&!p.notices[k.slice(5)])
  await disable(db,id);
  await exec(db,"UPDATE accounts SET prefs=json_patch(?,json_object('filters',json_extract(prefs,'$.filters'))),enabled=0,revision=revision+1,last_run=0 WHERE id=?",JSON.stringify(p),id)
  return json({ok:true,skipped})
 }else if(path==='/api/enable'){
  if(b.on!==true)await disable(db,id);check(!b.on||(a.prefs&&a.current_pdf&&a.revision===b.revision),'Review your saved preferences and PDF first.');
  const changed=await exec(db,'UPDATE accounts SET enabled=?,last_run=0 WHERE id=? AND revision=?',b.on===true?1:0,id,a.revision);
  check(changed.meta.changes,'Refresh and confirm your settings.')
 }else if(path==='/api/run'){
  check(a.enabled&&now-a.last_run>30000,'Enable the schedule and wait at least 30 seconds between runs.');
  check(await processAccount(db,id,'manual'),'A run is already in progress.')
 }else if(path==='/api/views'){
  check(Array.isArray(b.jobs)&&b.jobs.length>0&&b.jobs.length<=24&&b.jobs.every(validJobKey),'Invalid job list.')
  await exec(db,"INSERT INTO recommendation_views(uid,job,shown,skipped) SELECT ?,id,?,? FROM jobs WHERE id IN (SELECT value FROM json_each(?)) ON CONFLICT(uid,job) DO UPDATE SET skipped=max(recommendation_views.skipped,excluded.skipped)",id,now,b.skip===true?1:0,JSON.stringify(b.jobs))
 }else if(path==='/api/save'){
  check(a.prefs&&a.current_pdf,'Save a resume and preferences first.')
  const job=(await matches(db,a,'all')).find(j=>j.id===b.job);check(job,'Job no longer available.');
  if(b.pdf){
   check(b.revision===a.revision,'Resume selection changed. Refresh first.',409)
   check(await one(db,'SELECT 1 FROM pdfs p LEFT JOIN resume_tracks r ON r.pdf=p.id WHERE p.uid=? AND p.id=? AND length(p.body)>0 AND (p.id=? OR r.track IS NOT NULL)',id,b.pdf,a.current_pdf),'Version not found.',404)
   job.pdf=b.pdf
  }
  const saved=await record(db,a,job,'review',provider(job.id.split(':')[0]),'Saved for manual review. No application sent.').run()
  check(saved.meta.changes,'This opening is in your history or is no longer available. Refresh your workspace.',409)
 }else if(path==='/api/status'){
  const detail={offer:'Offer reported by you.',rejected:'Rejection reported by you.',reported:'You marked this as submitted. No verified receipt.',interview:'Interview reported by you.',closed:'Closed by you.'};
  check(Object.hasOwn(detail,b.status),'Unknown status');
  const change=await exec(db,"UPDATE applications SET status=?,detail=?,updated=? WHERE uid=? AND id=? AND channel!='sandbox' AND status IN ('review','reported','interview','submitted','uncertain','confirmed','offer','rejected') AND (status='review' OR ?!='reported') AND (status!='uncertain' OR ?='closed')",b.status,detail[b.status],now,id,b.id,b.status,b.status);
  check(change.meta.changes,'Record unavailable.')
 }else if(path==='/api/delete'&&b.confirm==='DELETE'){
  await ensureCandidates(db)
  check(!await one(db,'SELECT 1 FROM candidate_desks WHERE owner=?',id),'Hand off or remove your candidate drafts first.',409)
  await disconnect(env,id);
  await db.batch(['test_receipts WHERE app IN (SELECT id FROM applications WHERE uid=?)','applications WHERE uid=?','pdfs WHERE uid=?','accounts WHERE id=?'].map(sql=>db.prepare('DELETE FROM '+sql).bind(id)));
  return json({ok:true},200,{'Set-Cookie':cookie('__Host-desk','',0)})
 }else check(false,'Not found',404);
 return json({ok:true})
}
async function assignTrack(db,a,pdf,track){
 const id=a.id
 check(await one(db,'SELECT 1 FROM pdfs WHERE id=? AND uid=? AND length(body)>0',pdf,id),'Version not found.',404)
 const quick=JSON.parse(a.prefs)?.searchOnly===true
 // A search-only profile cannot hold submission permissions. Never retarget a permit.
 if(!quick)await disable(db,id)
 const guard='EXISTS(SELECT 1 FROM accounts a JOIN pdfs p ON p.uid=a.id WHERE a.id=? AND a.revision=? AND p.id=? AND length(p.body)>0)'
 const args=[id,a.revision,pdf]
 const changes=await db.batch([
  db.prepare("INSERT OR IGNORE INTO resume_tracks SELECT p.id,'general' FROM pdfs p WHERE p.id=? AND p.uid=? AND p.id<>? AND length(p.body)>0 AND NOT EXISTS(SELECT 1 FROM resume_tracks r JOIN pdfs x ON x.id=r.pdf WHERE x.uid=? AND r.track='general' AND length(x.body)>0) AND "+guard).bind(a.current_pdf,id,pdf,id,...args),
  db.prepare('DELETE FROM resume_tracks WHERE track=? AND pdf IN (SELECT id FROM pdfs WHERE uid=?) AND '+guard).bind(track,id,...args),
  db.prepare('INSERT OR REPLACE INTO resume_tracks(pdf,track) SELECT ?,? WHERE '+guard).bind(pdf,track,...args),
  db.prepare('UPDATE accounts SET current_pdf=?,revision=revision+1,enabled=CASE WHEN ? THEN enabled ELSE 0 END,last_run=0 WHERE id=? AND revision=? AND '+guard).bind(pdf,+quick,id,a.revision,...args)
 ])
 check(changes[3].meta.changes===1,'Refresh before assigning a resume.',409)
}
async function selectVersion(db,id,pdf){
 check(await one(db,'SELECT 1 FROM pdfs WHERE id=? AND uid=? AND length(body)>0',pdf,id),'Version not found.',404)
 await disable(db,id);
 const res=await exec(db,'UPDATE accounts SET current_pdf=?,revision=revision+1,enabled=0,last_run=0 WHERE id=? AND EXISTS (SELECT 1 FROM pdfs WHERE id=? AND uid=? AND length(body)>0)',pdf,id,pdf,id);
 check(res.meta.changes,'Version not found.',404)
}
export default {
 async fetch(r,env){
  const url=new URL(r.url);
  const app='app.autoapplydesk.com', apex='autoapplydesk.com';
  if(!url.pathname.startsWith('/api/')){
   const desk=/^\/desk(?:\.html|\/)?$/.test(url.pathname);
   if((url.hostname===apex||url.hostname==='www.'+apex)&&desk)
    return Response.redirect('https://'+app+'/desk'+url.search,302);
   if(url.hostname===app&&url.pathname==='/')
    return Response.redirect('https://'+app+'/desk'+url.search,302);
   if(url.hostname==='www.'+apex)
    return Response.redirect('https://'+apex+url.pathname+url.search,301);
   return env.ASSETS.fetch(r)
  }
  try{return await api(r,env)}catch(e){
   const reason=failure(e),limit=!e.status&&outage(reason,Date.now())
   if(limit)return json(limit.body,503,limit.headers)
   return json({error:e.status?e.message:'Request failed ('+reason+'). Try again.'},e.status||500)
  }
 },
 async queue(batch,env){await init21(env.DB);await consume(batch,env)},
 async scheduled(event,env){
  await init21(env.DB)
  const probe=env.TASKS?env.TASKS.send({kind:'probe',at:event.scheduledTime}):Promise.resolve()
  const supply=env.TASKS?env.TASKS.send({kind:'supply22',slot:Math.floor(event.scheduledTime/60000)}):Promise.resolve()
  const results=await Promise.allSettled([probe,supply,tick(env,event.scheduledTime,env.TASKS?ids=>sendTasks(env,'search',ids,event.scheduledTime):null),runApplications(env)])
  for(const outcome of results)if(outcome.status==='rejected')throw outcome.reason
 }
}
async function runApplications(env){
  if(env.BROWSER){
   await diagnostics(env)
   await drain(env,undefined,env.TASKS?ids=>sendTasks(env,'apply',ids):null)
   await exec(env.DB,"INSERT INTO meta(k,v) VALUES('dispatch-tick',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",Date.now())
  }
  await exec(env.DB,'DELETE FROM flows WHERE expires<?',Date.now());
  const due=await all(env.DB,"SELECT m.uid FROM mailbox m LEFT JOIN mail_options o ON o.uid=m.uid WHERE m.state!='expired' AND m.checked<? AND EXISTS (SELECT 1 FROM applications a WHERE a.uid=m.uid AND ((a.status IN ('submitted','reported','uncertain') AND a.updated>?) OR (o.enabled=1 AND a.status IN ('submitted','reported','uncertain','confirmed','interview') AND a.updated>?))) ORDER BY m.checked LIMIT ?",Date.now()-900000,Date.now()-604800000,Date.now()-45*86400000,env.TASKS?96:4)
  if(env.TASKS)return sendTasks(env,'mail',due.map(x=>x.uid))
  await Promise.allSettled(due.map(row=>syncMail(env,row.uid)))}

