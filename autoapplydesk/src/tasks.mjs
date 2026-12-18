// Messages contain an opaque account ID and a time slot, never a profile or document.
import {tables,runSupply} from './supply.mjs'
import {one,all,exec,processAccount,hash} from './queue.mjs'
import {runTurn} from './dispatch.mjs'
import {syncMail} from './google.mjs'
export const DAY=86400000
export const limit=(v,fallback,max)=>Number.isSafeInteger(+v)&&+v>0?Math.min(+v,max):fallback
export async function bump(db,name,n=1,now=Date.now()){
 await exec(db,'INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=v+excluded.v','ops:'+Math.floor(now/DAY)+':'+name,n)
}
export async function sendTasks(env,kind,ids,at=Date.now()){
 const key=Math.floor(at/60000)
 const messages=[...new Set(ids)].map(uid=>({body:{kind,uid,key}}))
 for(let i=0;i<messages.length;i+=100)await env.TASKS.sendBatch(messages.slice(i,i+100))
 if(messages.length)await bump(env.DB,'published',messages.length)
}
export async function handleTask(env,body,now=Date.now(),run={search:processAccount,apply:runTurn,mail:syncMail}){
 const {kind,uid,key}=body||{},db=env.DB
 if(!['search','apply','mail'].includes(kind)||typeof uid!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(uid)||!Number.isSafeInteger(key)||key>Math.floor(now/60000)||now-key*60000>600000)return 'expired'
 // One write wins even when the transport duplicates a delivery. Later cron slots
 // pick up unfinished work. Only a new preflight can advance a different opening.
 const digest=await hash(uid)
 const claim=await exec(db,"INSERT INTO diagnostics VALUES(?,'task',?,'') ON CONFLICT(id) DO UPDATE SET stamp=excluded.stamp WHERE stamp<excluded.stamp",'slot:'+kind+':'+digest,key*60000)
 if(!claim.meta.changes)return 'duplicate'
 if(kind==='search'){
  if(!await one(db,'SELECT 1 FROM accounts WHERE id=? AND enabled=1 AND last_run<? AND lease_until<?',uid,now-300000,now))return 'skipped'
  await run.search(db,uid,'scheduled')
 }else if(kind==='apply'){
  if(!env.BROWSER||!await one(db,'SELECT 1 FROM accounts WHERE id=?',uid))return 'skipped'
  await run.apply(env,uid)
 }else await run.mail(env,uid)
 return 'done'
}
export async function consume(batch,env){
 const counts={}
 for(const m of batch.messages){
  let status
  try{
   if(m.body?.kind==='supply22'){await runSupply(env,m.body.slot);m.ack();continue}
   if(m.body?.kind==='probe'){
    if(Number.isSafeInteger(m.body.at)&&Math.abs(Date.now()-m.body.at)<600000)
     await exec(env.DB,"INSERT INTO meta VALUES('probe-tick',?) ON CONFLICT(k) DO UPDATE SET v=max(v,excluded.v)",m.body.at)
    m.ack()
    continue
   }
   status=await handleTask(env,m.body)
  }
  catch{status='errors';console.warn('Queue work incomplete. Next scheduled pass will check outstanding work.')}
  // Never replay an external click. Persistent send locks are reconciled by sweep.
  m.ack();counts[status]=(counts[status]||0)+1
 }
 await Promise.all(Object.entries(counts).map(([k,n])=>bump(env.DB,k,n)))
 await exec(env.DB,"INSERT OR REPLACE INTO meta(k,v) VALUES('consumer-tick',?)",Date.now())
}
export async function init21(db){
 if(await one(db,"SELECT v FROM meta WHERE k='schema-0240'"))return
 for(const sql of migration)await exec(db,sql)
 await exec(db,"INSERT OR IGNORE INTO meta VALUES('schema-0221',1),('schema-0230',1),('schema-0240',1)")
}
export const migration=[
 ...tables,
 'CREATE TABLE IF NOT EXISTS resume_tracks(pdf TEXT PRIMARY KEY REFERENCES pdfs(id) ON DELETE CASCADE, track TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS tracker_notes(app TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE, note TEXT NOT NULL, follow_up TEXT NOT NULL, version INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS job_skills(job TEXT PRIMARY KEY REFERENCES analyst_evidence(job) ON DELETE CASCADE, checked INTEGER NOT NULL, tags TEXT NOT NULL)',
 "UPDATE analyst_evidence SET retry=0 WHERE risk LIKE '%experience%' AND retry>0 AND NOT EXISTS(SELECT 1 FROM meta WHERE k='schema-0221')",
 'CREATE INDEX IF NOT EXISTS dispatch_user_stamp ON dispatches(uid,stamp)',
 'CREATE INDEX IF NOT EXISTS app_state ON applications(status,updated)',
 'CREATE INDEX IF NOT EXISTS inbox_due ON mailbox(checked)',
 'CREATE INDEX IF NOT EXISTS task_expiry ON diagnostics(kind,stamp)',
 'CREATE INDEX IF NOT EXISTS expired_runs ON runs(at)',
 'CREATE TABLE IF NOT EXISTS mail_events(uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,app TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,kind TEXT NOT NULL,evidence TEXT UNIQUE NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(app,kind))',
 'CREATE TABLE IF NOT EXISTS mail_options(uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,enabled INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS invites21(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL)'
]
export async function isAdmin(env,uid){
 if(!env.ADMIN_HASH)return false
 const account=await one(env.DB,'SELECT email FROM identity JOIN google_accounts USING(uid) WHERE uid=?',uid)
 return !!account&&await hash(account.email.toLowerCase())===env.ADMIN_HASH
}
export async function allowEmail(env,email,now=Date.now()){
 const digest=await hash(email.trim().toLowerCase())
 if(env.BETA_USERS?.split(',').includes(digest)||env.SIGNUP==='open'||env.ADMIN_HASH===digest)return true
 if(!env.ADMIN_HASH)return false
 await init21(env.DB)
 return !!await one(env.DB,'SELECT 1 FROM invites21 WHERE digest=? AND expires>?',digest,now)
}
export async function operations(env,id,action,now=Date.now()){
 if(!await isAdmin(env,id))throw Object.assign(Error('Operator access required.'),{status:403})
 const db=env.DB
 await init21(db)
 if(action){
  const email=String(action.email||'').trim().toLowerCase()
  if(!['invite','withdraw'].includes(action.kind)||email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw Object.assign(Error('Check email.'),{status:400})
  const digest=await hash(email)
  if(action.kind==='invite')await exec(db,'INSERT INTO invites21 VALUES(?,?) ON CONFLICT(digest) DO UPDATE SET expires=max(expires,excluded.expires)',digest,now+14*DAY)
  else await exec(db,'DELETE FROM invites21 WHERE digest=?',digest)
 }
 const start=Math.floor(now/DAY)*DAY,prefix='ops:'+Math.floor(now/DAY)+':'
 const panel=await all(db,'SELECT k,v FROM meta WHERE (k>=? AND k<?) OR k IN (?,?,?)',prefix,prefix+'~','tick','dispatch-tick','consumer-tick')
 const stats=Object.fromEntries(panel.map(({k,v})=>[k.replace(prefix,''),v]))
 const activity=await one(db,"SELECT COUNT(*) AS users,COALESCE(sum(enabled),0) AS searches, (SELECT count(*) FROM permits WHERE expires>?) permits, (SELECT count(*) FROM mailbox WHERE state!='linked') disconnected, (SELECT count(*) FROM invites21 WHERE expires>?) invites FROM accounts",now,now)
 const global=await one(db,"SELECT count(*) checks, count(CASE WHEN (d.stage='submitted' OR r.at IS NOT NULL) THEN 1 END) AS success, count(CASE WHEN d.stage='uncertain' AND r.at IS NULL THEN 1 END) uncertain, count(CASE WHEN d.stage='review' THEN 1 END) holds FROM dispatches d LEFT JOIN receipts r ON r.app=d.app WHERE d.stamp>=? AND d.stage IN ('submitted','uncertain','review') AND d.mode='schedule'",start)
 const usage=await all(db,"SELECT detail FROM diagnostics WHERE kind='meter' AND stamp>=?",start)
 const seconds=usage.map(x=>Number(x.detail)||0),total=seconds.reduce((x,y)=>x+y,0)
 return {at:now,distributed:!!env.TASKS,signup:env.SIGNUP==='open'?'Open':'Invitation',...activity,...global,stats,seconds:total,secondsByUser:seconds.sort((a,b)=>b-a).slice(0,15),dailyLaunchLimit:limit(env.BROWSER_STARTS_DAY,500,1000000)}
}
