export const DAY=86400000, MAX_DAYS=30, AUTO_DAYS=7
export function sourceDate(value,now=Date.now()){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(value))return null
 const t=Date.parse(value)
 if(!Number.isFinite(t)||t<=0||t>now)return null
 const [y,m,d]=value.slice(0,10).split('-').map(Number)
 return new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10)===value.slice(0,10)?t:null
}
export function identity(doc){
 const raw=String(doc.requisition_id??'').trim().toLowerCase()
 // Some boards return "See Opening ID" on unrelated vacancies.
 const req=/^(?=.{2,90}$)(?=.*[1-9])[a-z0-9][a-z0-9._/-]*$/.test(raw)?raw:null
 const opening=/^[1-9]\d{0,15}$/.test(String(doc.internal_job_id))?String(doc.internal_job_id):null
 return {opening,req}
}
const fold=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,' ').trim()
// The family key is independent of city and board. Preserve team and seniority.
export function roleKey(title,location){
 let t=String(title||'').replace(/\s*\([^()]*\b(?:spring|fall) 20\d\d\)\s*$/i,'')
 const places=fold(location)
 const parts=t.split(/\s+[-–—|·]\s+|,\s+|\s*\((?=[^()]+\)$)/)
 while(parts.length>1){
  const last=fold(parts.at(-1))
  if(!last||/^(?:remote|hybrid|onsite|on site|us remote|remote us|usa|united states)$/.test(last)||(' '+places+' ').includes(' '+last+' '))parts.pop()
  else break
 }
 return fold(parts.join(' '))||fold(t)
}
export const signature=(title,location)=>roleKey(title,location)+'|'+fold(location)
export function sameOpening(a,b){
 if(a.company!==b.company)return false
 if(a.id===b.id||a.opening&&a.opening===b.opening||a.req&&a.req===b.req)return true
 const key=j=>j.title?roleKey(j.title,j.location):j.fingerprint?.split('|')[0]
 if(key(a)&&key(a)===key(b))return true
 if(a.opening&&b.opening||a.req&&b.req)return false
 return !!a.fingerprint&&a.fingerprint===b.fingerprint
}
export const eligible=(j,now=Date.now())=>!!j.dated&&j.published>0&&j.published<=now&&now-j.published<AUTO_DAYS*DAY
export const visible=(j,now=Date.now())=>j.seen>now-DAY&&j.seen<=now&&(j.published||j.first_seen)>now-MAX_DAYS*DAY&&(j.published||j.first_seen)<=now
export function recency(j,now=Date.now()){
 if(!j.dated||!j.published)return 4
 const age=now-j.published
 return age<DAY?0:age<3*DAY?1:age<AUTO_DAYS*DAY?2:3
}
export function byFreshness(a,b,now){
 return recency(a,now)-recency(b,now)||Number(b.priority)-Number(a.priority)||b.score-a.score||(b.published||0)-(a.published||0)||a.id.localeCompare(b.id)
}
// Workday only verifies the calendar day. The stored instant is a
// conservative lower bound, never the local time displayed to a student.
export const workdayListing=j=>/^https:\/\/[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\//i.test(j.url||'')
export function calendarDate(j){
 if(!j.dated||!Number.isFinite(j.published)||j.published<=0)return ''
 return new Date(j.published+(workdayListing(j)?14*3600000:0)).toISOString().slice(0,10)
}
export function dateLabel(j,now=Date.now()){
 if(workdayListing(j)&&j.dated&&j.published>0)return 'Posted '+calendarDate(j)+' · Workday · time unknown'
 if(!j.published&&j.first_seen>now-DAY&&j.first_seen<=now)return 'Found in the last 24h · posting date unavailable'
 if(!j.published)return 'Posting date unavailable'
 if(j.url?.startsWith('https://jobs.lever.co/'))return !j.dated?'Posting date unverified':recency(j,now)===0?'Posted in the last 24h':eligible(j,now)?'Verified within 7 days':'Outside verified 7-day window'
 const days=Math.floor((now-j.published)/DAY)
 const label=days<1?'Posted in the last 24h':days===1?'Posted 1 day ago':'Posted '+days+' days ago'
 return label+' · '+new Date(j.published).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
}
