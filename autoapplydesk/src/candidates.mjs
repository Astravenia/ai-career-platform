import {uuid,hash,all,one,exec} from './queue.mjs'
import {sources,provider,validJobKey,upstreamSlug,greenhouseLink} from '../public/catalog.mjs'

export const schema = `CREATE TABLE IF NOT EXISTS candidate_desks(
 uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
 first TEXT NOT NULL, last TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE,
 authorized INTEGER NOT NULL, transfer TEXT UNIQUE, expires INTEGER,
 UNIQUE(owner,email), CHECK(uid<>owner))`
export async function ensureCandidates(db){
 if(!await one(db,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='candidate_desks'"))await exec(db,schema)
}
function requireIt(ok,message,status=400){if(!ok)throw Object.assign(Error(message),{status})}
const line=(s,n)=>typeof s==='string'&&s.length<=n?s.trim():''
export async function candidates(db,owner,b,now){
 await ensureCandidates(db)
 if(!b)return all(db,'SELECT uid,first,last,email,authorized,expires FROM candidate_desks WHERE owner=? ORDER BY authorized DESC',owner)
 const first=line(b.first,55),last=line(b.last,55),email=line(b.email,180).toLowerCase()
 requireIt(b.authorized===true&&first&&last&&first.length+last.length<55&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a name and email and confirm permission to manage this profile.')
 const uid=uuid()
 const result=await db.batch([
  db.prepare('INSERT INTO accounts(id,login_hash,created) SELECT ?,?,? WHERE (SELECT count(*) FROM candidate_desks WHERE owner=?)<25 AND NOT EXISTS(SELECT 1 FROM candidate_desks WHERE owner=? AND email=?) AND NOT EXISTS(SELECT 1 FROM identity WHERE uid=? AND email=? COLLATE NOCASE)').bind(uid,await hash(uuid()+uuid()),now,owner,owner,email,owner,email),
  db.prepare('INSERT INTO candidate_desks(uid,owner,first,last,email,authorized) SELECT id,?,?,?,?,? FROM accounts WHERE id=?').bind(owner,first,last,email,now,uid)
 ])
 requireIt(result[1].meta.changes===1,'Use a different email or check the 25-draft limit.',409)
 return {uid}
}
export async function scoped(db,owner,uid,path,post){
 await ensureCandidates(db)
 const member=await one(db,'SELECT first,last,email,authorized,expires FROM candidate_desks WHERE uid=? AND owner=?',uid,owner)
 requireIt(member,'Candidate unavailable.',404)
 const ok=post?['profile','pdf','version','remove','swap','enable','run','views','save','status','prepare','transfer','discard','history','filters','candidate-login','analyze'].includes(path):
  path==='desk'||/^pdf\/[0-9a-f-]{36}$/.test(path)
 requireIt(ok,'Only the candidate can authorize live applications and connect an inbox.',403)
 return member
}
export async function transfer(db,owner,uid,b,now){
 requireIt(b.issue===true||b.issue===false,'Choose issue or revoke.')
 const code=b.issue?uuid():null
 const res=await exec(db,'UPDATE candidate_desks SET transfer=?, expires=? WHERE owner=? AND uid=?',code?await hash(code):null,code?now+86400000:null,owner,uid)
 requireIt(res.meta.changes,'Candidate unavailable.',404)
 return {code}
}
// A same-device handoff still requires a verified matching Google account and
// explicit acceptance. No transfer credential appears in a URL or browser storage.
export async function pendingHandoff(db,recipient,code,now){
 if(!code)return null
 return await one(db,'SELECT d.first,d.last,d.email,d.expires FROM candidate_desks d JOIN identity i ON i.email=d.email COLLATE NOCASE JOIN google_accounts g ON g.uid=i.uid WHERE i.uid=? AND d.transfer=? AND d.expires>? AND d.owner<>?',recipient,await hash(code),now,recipient)||null
}
// The Google-verified recipient must explicitly accept. A transaction moves an
// isolated draft only into an empty account. No sign-in, consent or grant moves.
export async function claim(db,id,b,now){
 await ensureCandidates(db)
 requireIt(b.accept===true&&typeof b.code==='string','Confirm this transfer.')
 const code=await hash(b.code.trim())
 const src=await one(db,'SELECT d.uid FROM candidate_desks d JOIN identity i ON i.email=d.email COLLATE NOCASE JOIN google_accounts g ON g.uid=i.uid WHERE i.uid=? AND d.transfer=? AND d.expires>? AND d.owner<>?',id,code,now,id)
 requireIt(src,'Check the code, expiration and signed-in Google address.',403)
 const uid=src.uid,nonce=uuid()
 const lock=' AND EXISTS(SELECT 1 FROM candidate_desks WHERE uid=? AND transfer=?)'
 const marked=(sql,...params)=>db.prepare(sql+lock).bind(...params,uid,nonce)
 const result=await db.batch([
  db.prepare("UPDATE candidate_desks SET transfer=? WHERE uid=? AND transfer=? AND expires>? AND email=(SELECT email FROM identity WHERE uid=?) AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND prefs IS NULL AND current_pdf IS NULL AND enabled=0) AND NOT EXISTS(SELECT 1 FROM pdfs WHERE uid=?) AND NOT EXISTS(SELECT 1 FROM applications WHERE uid=?) AND NOT EXISTS(SELECT 1 FROM mailbox WHERE uid=?) AND NOT EXISTS(SELECT 1 FROM recommendation_views WHERE uid=?) AND EXISTS(SELECT 1 FROM accounts WHERE id=? AND coalesce(lease_until,0)<?)").bind(nonce,uid,code,now,id,id,id,id,id,id,uid,now),
  marked("UPDATE accounts SET prefs=(SELECT prefs FROM accounts WHERE id=?),current_pdf=(SELECT current_pdf FROM accounts WHERE id=?),enabled=0,revision=revision+1 WHERE id=?",uid,uid,id),
  ...['pdfs','applications','recommendation_views','runs'].map(t=>marked('UPDATE '+t+' SET uid=? WHERE uid=?',id,uid)),
  marked("INSERT INTO runs SELECT ?,?,?,?,? WHERE 1",uuid(),id,now,'handoff','Candidate accepted draft. Review answers before enabling search.'),
  marked('DELETE FROM accounts WHERE id=?',uid)
 ])
 requireIt(result[0].meta.changes===1&&result.at(-1).meta.changes>0,'Transfer needs an empty personal desk and an idle draft. Nothing was merged.',409)
 return {ok:true}
}
export async function prior(db,a,b,now){
 requireIt(a.current_pdf&&a.prefs&&!a.enabled&&a.revision===b.revision&&Array.isArray(b.rows)&&b.rows.length&&b.rows.length<=20,'Pause search and save a profile and resume before importing up to 20 records.')
 const writes=b.rows.map(r=>{
  const title=line(r.title,300),location=line(r.location,200)
  requireIt(title&&validJobKey(r.job)&&['reported','review','closed'].includes(r.status),'Check the job ID, title and status.')
  const [board,id]=r.job.split(':'),kind=provider(board),slug=upstreamSlug(board)
  requireIt(['greenhouse','ashby','lever'].includes(kind),'Use a supported job board ID.')
  const url=kind==='greenhouse'?greenhouseLink(board,{id}):'https://'+(kind==='ashby'?'jobs.ashbyhq.com/':'jobs.lever.co/')+slug+'/'+id
  const at=Number(r.at)
  requireIt(Number.isSafeInteger(at)&&at>0&&at<=now,'Use the original record date.')
  return db.prepare("INSERT INTO applications SELECT ?,id,?,current_pdf,?,?,?,?,0,?,?,?,NULL,?,? FROM accounts WHERE id=? AND enabled=0 AND revision=? AND current_pdf=? ON CONFLICT(uid,job) DO NOTHING")
   .bind(uuid(),r.job,sources[board],title,location,url,r.status,kind,'Imported history. No submission or verified receipt from this import.',at,at,a.id,a.revision,a.current_pdf)
 })
 const results=await db.batch(writes)
 return {added:results.reduce((s,x)=>s+x.meta.changes,0)}
}
