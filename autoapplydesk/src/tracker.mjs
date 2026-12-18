import {sources} from '../public/catalog.mjs'
import {hash,exec,uuid,one} from './queue.mjs'
const requireValue=(ok,message,status=400)=>{if(!ok)throw Object.assign(Error(message),{status})}
export async function saveNote(db,a,b){
 const {note,followUp,id,version}=b
 requireValue(typeof note==='string'&&note.length<=1500&&typeof followUp==='string'&&Number.isSafeInteger(version)&&version>=0,'Check your note and follow-up.')
 requireValue(!followUp||(/^20\d\d-\d\d-\d\d$/.test(followUp)&&Number.isFinite(Date.parse(followUp))&&new Date(followUp).toISOString().slice(0,10)===followUp),'Check your calendar date.')
 const update=await exec(db,`INSERT INTO tracker_notes(app,note,follow_up,version)
 SELECT id,?,?,1 FROM applications WHERE id=? AND uid=? AND channel!='sandbox'
 AND coalesce((SELECT version FROM tracker_notes WHERE app=?),0)=?
 ON CONFLICT(app) DO UPDATE SET note=excluded.note,follow_up=excluded.follow_up,version=version+1`,note.trim(),followUp,id,a.id,id,version)
 requireValue(update.meta.changes===1,'This record changed. Refresh before editing.',409)
 return {ok:true}
}
export async function addExternal(db,a,b,now){
 const line=(v,max)=>typeof v==='string'&&v.length<=max?v.trim().replace(/\s+/g,' '):''
 const entered=line(b.company,120)
 const company=Object.values(sources).find(x=>x.toLowerCase()===entered.toLowerCase())||entered
 const title=line(b.title,180),location=line(b.location,150)
 const url=line(b.url,1200)
 requireValue(company&&title&&a.current_pdf&&a.revision===b.revision&&['review','reported','interview'].includes(b.status),'Check the company, title and selected resume.')
 if(b.url){
  let u
  try{u=new URL(url)}catch{}
  requireValue(u&&u.protocol==='https:'&&!u.username&&!u.password,'Use a public HTTPS job link or leave it empty.')
 }
 const pdf=b.pdf||a.current_pdf
 if(b.pdf)requireValue(await one(db,'SELECT 1 FROM pdfs WHERE id=? AND uid=? AND length(body)>0',pdf,a.id),'Version not found.',404)
 const job='manual:'+await hash(JSON.stringify([company.toLowerCase(),title.toLowerCase()]))
 const result=await exec(db,`INSERT OR IGNORE INTO applications(id,uid,job,pdf,company,title,location,url,score,status,channel,detail,created,updated)
 SELECT ?,id,?,?,?,?,?,?,0,?,'manual','Added by you. No verified submission.',?,? FROM accounts
 WHERE id=? AND current_pdf=? AND revision=? AND NOT EXISTS(SELECT 1 FROM applications WHERE uid=? AND channel!='sandbox'
 AND ((lower(trim(company))=lower(?) AND lower(trim(title))=lower(?)) OR (url<>'' AND url=?)))`,uuid(),job,pdf,company,title,location,url,b.status,now,now,a.id,a.current_pdf,a.revision,a.id,company,title,url)
 requireValue(result.meta.changes===1,'Already tracked or the selected resume changed. Check Applications.',409)
 return {ok:true}
}
