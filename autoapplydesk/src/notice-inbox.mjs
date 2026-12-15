import {noticeRules} from '../public/answers.mjs'
import {waitingNotice} from '../public/privacy-options.mjs'
import {noticeVersion} from './notices.mjs'
import {all,newMatch} from './queue.mjs'
import {liveGate,liveArgs} from './postings.mjs'
import {DAY} from '../public/freshness.mjs'

// Only scheduled records stopped before opening the browser, under the same active grant.
const where="j.uid=? AND j.channel='greenhouse' AND j.status='review' AND j.detail=? AND j.created>? AND d.uid=j.uid AND d.stage='review' AND d.mode='schedule' AND d.rev=? AND a.revision=d.rev AND a.enabled=1 AND a.current_pdf=j.pdf AND p.pdf=j.pdf AND p.revision=d.rev AND p.expires>? AND j.created>=p.since AND j.company IN (SELECT value FROM json_each(p.companies)) AND NOT EXISTS (SELECT 1 FROM json_each(a.prefs,'$.filters.excluded') WHERE value=j.company) AND "+liveGate(true)
const from=' FROM applications j JOIN dispatches d ON d.app=j.id JOIN accounts a ON a.id=j.uid JOIN permits p ON p.uid=j.uid WHERE '+where
const args=(a,now)=>[a.id,waitingNotice,now-DAY,a.revision,now,...liveArgs(true,now)]
export async function noticeGroups(db,a,now=Date.now()){
 const rows=await all(db,'SELECT j.id,j.job,j.company'+from,...args(a,now))
 const groups={}
 for(const row of rows){
  const board=row.job.split(':')[0]
  if(!Object.hasOwn(noticeRules,board)||noticeRules[board].company!==row.company)continue
  ;(groups[board]??=[]).push(row.id)
 }
 return groups
}
function requireMatch(condition){
 if(!condition)throw Object.assign(Error('Notice, schedule or eligible jobs changed. Refresh and review the current notices.'),{status:409})
}
export async function confirmGroup(db,a,b,versionFor=noticeVersion){
 requireMatch(b.accept===true&&b.revision===a.revision&&a.prefs&&b.versions&&typeof b.versions==='object')
 const boards=Object.keys(b.versions)
 requireMatch(boards.length>0&&boards.every(k=>Object.hasOwn(noticeRules,k)&&/^[a-f0-9]{64}$/.test(b.versions[k])))
 const current=await noticeGroups(db,a)
 requireMatch(boards.every(k=>current[k]?.length))
 const versions=await Promise.all(boards.map(board=>versionFor(board)))
 requireMatch(boards.every((k,i)=>versions[i]&&versions[i]===b.versions[k]))
 const now=Date.now(),p=JSON.parse(a.prefs),ids=JSON.stringify(boards.flatMap(k=>current[k]))
 p.notices??={}
 for(const k of boards)p.notices[k]={version:b.versions[k],at:now}
 const next=JSON.stringify(p)
 // A concurrent pause, change in profile, or elapsed grant cannot be undone by this action.
 const eligible='SELECT j.id'+from+' AND j.id IN (SELECT value FROM json_each(?))'
 const result=await db.batch([
  db.prepare('UPDATE accounts SET prefs=? WHERE id=? AND revision=? AND prefs=? AND EXISTS('+eligible+')').bind(next,a.id,a.revision,a.prefs,...args(a,now),ids),
  db.prepare('UPDATE applications SET detail=?,updated=? WHERE id IN ('+eligible+' AND a.prefs=?)').bind(newMatch,now,...args(a,now),ids,next),
  db.prepare("DELETE FROM dispatches WHERE uid=? AND rev=? AND stage='review' AND mode='schedule' AND app IN (SELECT id FROM applications WHERE uid=? AND updated=? AND detail=? AND status='review' AND id IN (SELECT value FROM json_each(?)))").bind(a.id,a.revision,a.id,now,newMatch,ids)
 ])
 requireMatch(result[0].meta.changes===1&&result[2].meta.changes>0)
 return {ok:true,count:result[2].meta.changes}
}
