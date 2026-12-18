import {allowEmail,init21} from './tasks.mjs'
import {one,all,exec,hash,uuid} from './queue.mjs'
export const origin='https://app.autoapplydesk.com', preview='https://autoapplydesk.example.workers.dev'
const scope='https://www.googleapis.com/auth/gmail.readonly',tokenURL='https://oauth2.googleapis.com/token'
const encode=s=>new TextEncoder().encode(s)
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const unpack=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)))
const key=env=>crypto.subtle.importKey('raw',Uint8Array.from(env.MAIL_KEY.match(/../g),s=>parseInt(s,16)),'AES-GCM',false,['encrypt','decrypt'])
export async function seal(env,uid,secret){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(uid)},await key(env),encode(secret)))
}
export async function open(env,uid,box){
 const [iv,block]=box.split('.')
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack(iv),additionalData:encode(uid)},await key(env),unpack(block)))
}
export async function startGoogle(env,uid=null,sid=null,host=origin,draft=null){
 if(![origin,preview].includes(host))throw Error();const callback=host+'/api/callback'
 const state=random(),verifier=random(),mail=!!uid
 const challenge=b64(await crypto.subtle.digest('SHA-256',encode(verifier)))
 await exec(env.DB,'INSERT INTO flows VALUES (?,?,?,?,?,?)',await hash(state),draft?'candidate:'+draft:mail?'mail':'login',uid,sid,verifier,Date.now()+600000)
 const args=new URLSearchParams({client_id:env.GOOGLE_ID,redirect_uri:callback,response_type:'code',state,code_challenge_method:'S256',code_challenge:challenge,scope:'openid email'+(mail?' '+scope:''),prompt:mail?'select_account consent':'select_account',...(mail?{access_type:'offline'}:{})})
 return {state,url:'https://accounts.google.com/o/oauth2/v2/auth?'+args}
}
async function exchange(env,fields){
 const res=await fetch(tokenURL,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),body:new URLSearchParams({client_id:env.GOOGLE_ID,client_secret:env.GOOGLE_SECRET,...fields})})
 const d=await res.json().catch(()=>{throw Error('token_http_'+res.status)})
 if(!res.ok||!d.access_token)throw Error(d.error==='invalid_grant'?'expired':['invalid_client','invalid_request','unauthorized_client','redirect_uri_mismatch'].includes(d.error)?d.error:'token_http_'+res.status)
 return d
}
const authed=async (url,token)=>{
 const r=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'manual',signal:AbortSignal.timeout(9000)})
 if(!r.ok)throw Error(r.status===401?'expired':(url.includes('openidconnect')?'identity_http_':'gmail_http_')+r.status)
 return r.json()
}
export async function finishGoogle(env,url,state,sid){
 const db=env.DB,callback=url.origin+'/api/callback'
 if(![origin,preview].includes(url.origin)||!state||state!==url.searchParams.get('state'))return {error:'state'}
 const flow=await db.prepare('DELETE FROM flows WHERE id=? AND expires>? RETURNING *').bind(await hash(state),Date.now()).first()
 if(!flow)return {error:'state'}
 const code=url.searchParams.get('code')
 if(!code)return {error:'cancelled'}
 if(flow.uid&&(flow.sid!==sid||!await one(db,'SELECT uid FROM sessions WHERE uid=? AND id=? AND expires>?',flow.uid,sid,Date.now())))return {error:'state'}
 const draft=flow.kind.startsWith('candidate:')?flow.kind.slice(10):null
 let staged
 if(draft){
  if(flow.uid||!sid||flow.sid!==sid)return {error:'state'}
  staged=await one(db,'SELECT d.email,d.owner FROM candidate_desks d JOIN sessions s ON s.uid=d.owner WHERE d.uid=? AND s.id=? AND s.expires>?',draft,sid,Date.now())
  if(!staged)return {error:'state'}
 }
 const t=await exchange(env,{grant_type:'authorization_code',code,redirect_uri:callback,code_verifier:flow.verifier})
 const user=await authed('https://openidconnect.googleapis.com/v1/userinfo',t.access_token)
 if(!user.sub||!user.email||user.email_verified!==true)return {error:'verify'}
 const email=user.email.toLowerCase()
 if(!flow.uid){
  if(staged&&staged.email.toLowerCase()!==email)return {error:'candidate'}
  let record=await one(db,'SELECT uid FROM google_accounts WHERE sub=?',user.sub)
  if(!await allowEmail(env,email))return {error:'beta'}
  if(!record){
   const uid=uuid()
   await db.batch([db.prepare('INSERT INTO accounts(id,login_hash,created) VALUES(?,?,?)').bind(uid,await hash(random()),Date.now()),db.prepare('INSERT INTO google_accounts VALUES(?,?)').bind(user.sub,uid)])
   record={uid}
   if(env.ADMIN_HASH){await init21(db);await exec(db,"UPDATE invites21 SET expires=? WHERE digest=? AND expires>?",8640000000000000,await hash(email),Date.now())}
  }
  await exec(db,'INSERT OR REPLACE INTO identity VALUES(?,?)',record.uid,email)
  if(staged){
   const code=random(),now=Date.now()
   const res=await exec(db,'UPDATE candidate_desks SET transfer=?,expires=? WHERE uid=? AND owner=? AND email=? AND owner<>? AND (expires IS NULL OR expires<=?) AND EXISTS(SELECT 1 FROM sessions WHERE uid=? AND id=? AND expires>?)',await hash(code),now+600000,draft,staged.owner,email,record.uid,now,staged.owner,sid,now)
   if(!res.meta.changes)return {error:'state'}
   return {login:record.uid,handoff:code}
  }
  return {login:record.uid}
 }
 if(!t.refresh_token||!t.scope?.split(' ').includes(scope))return {error:'scope'}
 const profile=await authed('https://gmail.googleapis.com/gmail/v1/users/me/profile',t.access_token)
 if(profile.emailAddress?.toLowerCase()!==email)return {error:'verify'}
 const a=await one(db,'SELECT prefs FROM accounts WHERE id=?',flow.uid)
 if(!a||a.prefs&&JSON.parse(a.prefs).email!==email)return {error:'mismatch'}
 await db.batch([db.prepare('DELETE FROM permits WHERE uid=?').bind(flow.uid),db.prepare("INSERT OR REPLACE INTO mailbox(uid,email,secret,connected) VALUES(?,?,?,?)").bind(flow.uid,email,await seal(env,flow.uid,t.refresh_token),Date.now())])
 return {mail:true}
}
export async function disconnect(env,id){
 const db=env.DB,b=await one(db,'SELECT secret FROM mailbox WHERE uid=?',id)
 await db.batch([db.prepare('DELETE FROM mailbox WHERE uid=?').bind(id),db.prepare('DELETE FROM permits WHERE uid=?').bind(id),db.prepare("DELETE FROM flows WHERE uid=?").bind(id)])
 if(!b)return true
 try{
  const r=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(6000),body:new URLSearchParams({token:await open(env,id,b.secret)})})
  return r.ok
 }catch{return false}
}
const norm=v=>v.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
export function outcomeType(subject){
 const s=norm(subject||'')
 if(/\b(cancelled|canceled|reschedule|withdrawn|reminder|feedback|survey|newsletter|job alert|no longer hiring|test invitation)\b/.test(s))return ''
 if(/\b(application (?:declined|rejected|unsuccessful)|not (?:selected|moving forward|proceeding)|will not (?:be moving|move) forward|unsuccessful application)\b/.test(s))return 'rejected'
 if(/\b(interview invitation|invitation to interview|invite to interview|schedule (?:your |an )?interview|interview request|interview confirmation)\b/.test(s))return 'interview'
 return ''
}
export function associate(msg,rows,kind='receipt'){
 const h=Object.fromEntries((msg.payload?.headers||[]).map(v=>[v.name.toLowerCase(),v.value]))
 const from=(h.from||'').match(/@([a-z0-9.-]+)>?\s*$/i)?.[1]?.toLowerCase()
 if(!from||!/^mx\.google\.com;[\s\S]*\bdmarc=pass\b/i.test(h['authentication-results']||''))return null
 const subject=norm(h.subject||'')
 if(kind!=='receipt'){
  if(!['interview','rejected'].includes(kind)||outcomeType(subject)!==kind)return null
 }else if(outcomeType(subject)||!/\b(thank(s| you) for (your application|applying)|application (received|confirmation)|received your application)\b/.test(subject))return null
 const choices=rows.filter(a=>{
  const brand=a.company.toLowerCase()
  const org=brand==='reddit'?'reddit.com':brand==='discord'?'discord.com':brand+'.com'
  const valid=from===org||from.endsWith('.'+org)||(['greenhouse.io','greenhouse-mail.io','us.greenhouse-mail.io','eu.greenhouse-mail.io','ashbyhq.com','jobs.ashbyhq.com','lever.co','hire.lever.co','myworkday.com','myworkdayjobs.com','smartrecruiters.com'].includes(from)&&!!norm(brand)&&(' '+subject+' ').includes(' '+norm(brand)+' '))
  return valid&&Number(msg.internalDate)>=a.sent-60000&&Number(msg.internalDate)<a.sent+(kind==='receipt'?7:45)*86400000&&(' '+subject+' ').includes(' '+norm(a.title)+' ')
 })
 return choices.length===1?choices[0]:null
}
export async function syncMail(env,id,force=false){
 const db=env.DB,now=Date.now()
 const before=await one(db,'SELECT checked,state FROM mailbox WHERE uid=?',id)
 const box=await db.prepare("UPDATE mailbox SET checked=? WHERE uid=? AND checked<? AND state!='expired' RETURNING *").bind(now,id,now-(force?30000:900000)).first()
 if(!box)return
 try{
  const track=(await one(db,'SELECT enabled FROM mail_options WHERE uid=?',id))?.enabled===1
  const rows=await all(db,"SELECT a.id,a.title,a.company,a.status,coalesce(d.stamp,CASE WHEN a.status='reported' THEN a.updated ELSE a.created END) sent FROM applications a LEFT JOIN dispatches d ON d.app=a.id WHERE a.uid=? AND a.channel!='sandbox' AND a.status IN ('submitted','uncertain','reported','confirmed','interview') AND a.updated>?",id,now-(track?45:7)*86400000)
  if(!rows.length&&!force)return
  const t=await exchange(env,{grant_type:'refresh_token',refresh_token:await open(env,id,box.secret)})
  const root='https://gmail.googleapis.com/gmail/v1/users/me/'

  if(!rows.length)await authed(root+'profile',t.access_token)
  else{
   const days=track?45:7
   const after=before?.state==='linked'&&before.checked?Math.max(before.checked-3600000,now-days*86400000):now-days*86400000
   const q='after:'+Math.floor(after/1000)+' -in:sent -in:drafts {subject:"application received" subject:"application confirmation" subject:"for applying" subject:"your application" subject:"received your application"'+(track?' subject:interview subject:"not selected" subject:"not moving forward" subject:"not be moving forward" subject:"application declined" subject:"application rejected" subject:"unsuccessful application"':'')+'}'
   let next=''
   for(let page=0;page<4;page++){
    const list=await authed(root+'messages?maxResults=25&q='+encodeURIComponent(q)+(next?'&pageToken='+encodeURIComponent(next):''),t.access_token)
    for(const msg of list.messages||[]){
    const m=await authed(root+'messages/'+encodeURIComponent(msg.id)+'?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Authentication-Results&fields=internalDate,payload(headers)',t.access_token)
    const kind=track?outcomeType(m.payload?.headers?.find(h=>h.name.toLowerCase()==='subject')?.value):''
    const a=associate(m,rows,kind||'receipt')
    if(!a)continue
    const evidence=await hash(id+':'+msg.id)
    if(kind){
     const stamp=Number(m.internalDate)
     if(stamp<=now)await exec(db,"INSERT OR IGNORE INTO mail_events SELECT uid,id,?,?,? FROM applications WHERE uid=? AND id=? AND status IN ('reported','submitted','confirmed','interview','uncertain') AND EXISTS(SELECT 1 FROM mailbox m JOIN mail_options o ON m.uid=o.uid WHERE m.uid=? AND m.secret=? AND o.enabled=1)",kind,evidence,stamp,id,a.id,id,box.secret)
     continue
    }
    await db.batch([db.prepare("INSERT OR IGNORE INTO receipts SELECT uid,id,?,? FROM applications WHERE uid=? AND id=? AND status IN ('submitted','reported','uncertain') AND EXISTS(SELECT 1 FROM mailbox WHERE uid=? AND secret=?)").bind(evidence,now,id,a.id,id,box.secret),db.prepare("UPDATE applications SET status='confirmed',receipt=?,detail='Matching confirmation email received.',updated=? WHERE id=? AND uid=? AND EXISTS(SELECT 1 FROM receipts WHERE app=? AND evidence=?) AND status IN ('reported','submitted','uncertain')").bind('MAIL-'+evidence.slice(0,12),now,a.id,id,a.id,evidence)])

    }
    next=list.nextPageToken
    if(!next)break
    if(page===3)throw Error('mail backlog')
   }
  }
  await exec(db,"UPDATE mailbox SET total=(SELECT COUNT(*) FROM receipts WHERE uid=?),state='linked' WHERE uid=? AND secret=?",id,id,box.secret)
 }catch(e){await exec(db,'UPDATE mailbox SET state=? WHERE uid=? AND secret=?',e.message==='expired'?'expired':'retry',id,box.secret)}
}
