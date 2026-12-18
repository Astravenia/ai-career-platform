import {one,all,exec,uuid} from './queue.mjs'
import {DAY} from '../public/freshness.mjs'
import {disable} from './dispatch.mjs'
export const accessSQL="CREATE TABLE IF NOT EXISTS desk_access(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,operator TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,created INTEGER NOT NULL,expires INTEGER NOT NULL,revoked INTEGER,last_used INTEGER,CHECK(uid<>operator))"
function must(v){if(!v)throw Object.assign(Error('Check the invited operator email, permission and expiration.'),{status:403})}
export async function access(db,id,b,now){
 if(!await one(db,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='desk_access'"))await exec(db,accessSQL)
 const user=await one(db,'SELECT email FROM identity WHERE uid=?',id)
 must(user)
 if(b.action==='grant'){
  must(b.confirm===true&&[7,30,90].includes(b.days)&&typeof b.email==='string')
  const email=b.email.trim().toLowerCase()
  const target=await all(db,'SELECT i.uid FROM identity i JOIN google_accounts g ON g.uid=i.uid WHERE i.email=? AND i.uid<>?',email,id)
  must(target.length===1)
  const op=target[0].uid
  await db.batch([db.prepare('UPDATE desk_access SET revoked=? WHERE uid=? AND operator=? AND revoked IS NULL').bind(now,id,op),db.prepare('INSERT INTO desk_access VALUES(?,?,?,?,?,NULL,NULL)').bind(uuid(),id,op,now,now+b.days*DAY)])
 }else if(b.action==='revoke'){
  must((await exec(db,'UPDATE desk_access SET revoked=? WHERE id=? AND uid=? AND revoked IS NULL',now,b.id,id)).meta.changes)
 }else if(['inspect','pause','search'].includes(b.action)){
  const grant=await db.prepare("UPDATE desk_access SET last_used=? WHERE operator=? AND id=? AND expires>? AND revoked IS NULL RETURNING uid").bind(now,id,b.id,now).first()
  must(grant)
  const uid=grant.uid
  if(b.action==='pause')await disable(db,uid,true)
  if(b.action==='search')await exec(db,"UPDATE accounts SET last_run=0 WHERE enabled=1 AND id=? AND EXISTS(SELECT 1 FROM desk_access WHERE id=? AND operator=? AND revoked IS NULL AND expires>?)",uid,b.id,id,Date.now())
  const rows=await all(db,"SELECT company,title,status,updated FROM applications WHERE uid=? AND channel!='sandbox' AND EXISTS(SELECT 1 FROM desk_access WHERE id=? AND operator=? AND revoked IS NULL AND expires>?) ORDER BY updated DESC LIMIT 50",uid,b.id,id,Date.now())
  await exec(db,'INSERT INTO runs SELECT ?,id,?,?,? FROM accounts WHERE id=?',uuid(),now,'delegated',user.email+' · '+b.action,uid)
  return {rows}
 }else must(b.action==='list')
 return {mine:await all(db,'SELECT a.id,i.email,a.expires,a.last_used FROM desk_access a JOIN identity i ON i.uid=a.operator WHERE a.uid=? AND a.revoked IS NULL AND a.expires>?',id,now),
 clients:await all(db,'SELECT a.id,i.email,a.expires FROM desk_access a JOIN identity i ON i.uid=a.uid WHERE a.operator=? AND a.revoked IS NULL AND a.expires>?',id,now)}
}
