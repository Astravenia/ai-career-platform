import {DAY,roleKey} from './freshness.mjs'
import {eligible} from './freshness.mjs'
import {totals,onHold} from './progress.mjs'
export function listingNote(j,supported,now=Date.now()){
 const labels=[]
 if(j.caution)labels.push(j.caution)
 if(j.explore)labels.push('Outside saved role preferences')
 else if(j.related)labels.push(j.evidence?'Evidence found · discovery only':'Related title only')
 if(!j.dated||!j.published||j.published>now)labels.push(j.fallback?'Undated backup · actual age unknown':'Posting date unverified')
 else if(!eligible(j,now))labels.push('Outside 7-day window')
 if(!supported.includes(j.company))labels.push('Apply on employer site')
 return labels.join(' · ')||'Form check available'
}
export function reason(row,permit,now=Date.now()){
 const msg=row.detail||''
 if(row.status==='uncertain'||row.stage==='uncertain'&&!row.receiptAt)return 'Check receipt before retrying'
 if(row.status!=='review')return ''
 if(/imported|saved for manual/i.test(msg))return 'Imported or manually saved'
 if(/consent|notice|declaration|privacy/i.test(msg))return 'Employer declaration'
 if(/demographic|verification|captcha/i.test(msg))return 'Employer verification or demographics'
 if(/TS\/SCI clearance/i.test(msg))return 'Security clearance required'
 if(/export licen[cs]e/i.test(msg))return 'Export license condition'
 if(/years of experience/i.test(msg))return 'Experience requirement'
 if(/sponsor/i.test(msg))return 'Sponsorship question or restriction'
 if(/experience|clearance|eligibility|restrictions/i.test(msg))return 'Eligibility check'
 if(/answer|settings|profile/i.test(msg)&&!msg.startsWith('Matched your search.'))return 'Missing answers'
 if(/closed|posting time|unavailable|no longer/i.test(msg))return 'Availability or date'
 if(row.stage==='review')return 'Form or submission review'
 if(!row.dated||!row.published)return 'Unknown publication date'
 if(row.published>now||now-row.published>=7*DAY)return 'Outside 7-day window'
 if(permit&&row.created<permit.since)return 'Before current authorization'
 if(now-row.created>=DAY)return 'Queue window expired'
 if(!permit||!permit.firms.has(row.company))return 'Outside current authorization'
 return 'Awaiting form check'
}
export function report(apps,permit,now=Date.now()){
 const end=Math.floor(now/DAY)*DAY+DAY,begin=end-7*DAY
 const p=permit?{...permit,firms:new Set(JSON.parse(permit.companies))}:null
 const real=apps.filter(j=>j.channel!=='sandbox'),groups={},history=new Set()
 const days=Array.from({length:7},(_,i)=>({date:new Date(begin+i*DAY).toISOString().slice(0,10),sites:0,email:0,review:0,saved:0,uncertain:0,auto:0,firstDay:0,reserved:0,stale:0,unknown:0,repeats:0,checks:0,interviews:0,rejections:0}))
 const day=t=>t>=begin&&t<end?days[Math.floor((t-begin)/DAY)]:null
 for(const j of [...real].sort((a,b)=>(a.dispatchAt||a.created)-(b.dispatchAt||b.created))){
  const d=day(j.dispatchAt||j.created),em=day(j.receiptAt),a=day(j.updated||j.created)
  if(em)em.email++
  const event=day(j.outcomeAt)
  if(j.outcome==='interview'&&event)event.interviews++
  else if(j.status==='interview'&&a)a.interviews++
  if(j.outcome==='rejected'&&event)event.rejections++
  if(j.status==='review'&&a){if(onHold(j))a.review++;else a.saved++;const k=reason(j,p,now);groups[k]=(groups[k]||0)+1}
  const sent=j.stage==='submitted'||j.status==='submitted'||!!j.receiptAt
  if(d){
   if(j.stage==='submitted'||j.status==='submitted')d.sites++
   if(j.stage==='uncertain'&&!j.receiptAt)d.uncertain++
   if(j.mode==='schedule'&&['sending','submitted','uncertain'].includes(j.stage))d.reserved++
   if(j.mode==='schedule'&&['review','submitted','uncertain'].includes(j.stage))d.checks++
   if(sent&&j.mode==='schedule'){
    d.auto++
    if(!j.dated||!j.published||!j.dispatchAt||j.published>j.dispatchAt)d.unknown++
    else if(j.dispatchAt-j.published<DAY)d.firstDay++
    else if(j.dispatchAt-j.published>=7*DAY)d.stale++
   }
  }
  if(sent||j.status==='reported'){
   const key=j.company+'|'+roleKey(j.title,j.location)
   if(d&&sent&&history.has(key))d.repeats++
   history.add(key)
  }
 }
 const sum=k=>days.reduce((n,d)=>n+d[k],0)
 return {days,groups,firstDay:sum('firstDay'),activeDays:days.filter(d=>d.checks>0).length,overLimit:days.filter(d=>d.reserved>20).length,checked:sum('checks'),success:sum('auto'),rate:sum('checks')?Math.round(1000*sum('auto')/sum('checks'))/10:null,unknown:sum('unknown'),stale:sum('stale'),repeats:sum('repeats'),total:totals(real,now)}
}
export function weeklyCSV(r){
 const keys=Object.keys(r.days[0])
 return [keys.join(','),...r.days.map(day=>keys.map(k=>day[k]).join(',')),'','Hold or saved status,Count',...Object.entries(r.groups).map(([k,v])=>k+','+v)].join('\r\n')
}

// Count only the known form fields. Never send values to analytics or
// infer that a submitted form or an unseen hosted question is complete.
export function reviewSummary(fields,hasResume){
 let prepared=0,missing=0,review=0
 for(const field of fields){
  if(field.source==='profile'){
   if(field.value&&(field.name!=='resume'||hasResume))prepared++
   else if(field.required)missing++
  }else if(field.required)review++
 }
 return {prepared,missing,review}
}
