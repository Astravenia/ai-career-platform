import {skills,roles} from './match.mjs'
import {byFreshness,recency} from './freshness.mjs'
import {levelOf} from './discovery.mjs'

export function extractSkills(input){
 const text=String(input).replace(/\bpower\s*bi\b/gi,'Power BI').replace(/\bA\s*[/-]\s*B\s+test(?:s|ing)?\b/gi,'A/B testing')
 return skills.filter(k=>{
  if(k==='R')return /(?:^|[\s,(])R(?:$|[\s,).;/])|\b(?:RStudio|tidyverse|ggplot2)\b/i.test(text.replace(/\bR\s*&\s*D\b/gi,''))
  if(k==='Go')return /\bgolang\b|\bGo (?:developer|engineer|programming|language)\b|(?:^|[,|])\s*Go\s*(?:[,|]|$)/im.test(text)
  if(k==='SQL')return /\b(?:SQL|MySQL|PostgreSQL|T-SQL|BigQuery SQL)\b/i.test(text)
  return new RegExp('\\b'+k+'\\b','i').test(text)
 })
}
const indicators=[
 ['SQL','Tableau','Power BI','Excel','Looker','A/B testing'],
 ['Python','R','A/B testing','TensorFlow','PyTorch','SQL'],
 ['Excel','Power BI','Tableau','SQL'],
 ['dbt','Snowflake','Looker','SQL'],
 ['PyTorch','TensorFlow','Python','AWS'],
 ['Spark','Snowflake','dbt','AWS','SQL'],
 ['Java','React','TypeScript','Go']
]
export function resumeInfo(input){
 const lines=input.normalize('NFKC').split(/\n/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean)
 const text=lines.join('\n'), found=extractSkills(text)
 const name=lines[0]?.match(/^([\p{Lu}][\p{L}'’-]{1,30}) ([\p{Lu}][\p{L}'’-]{1,30})(?:$| [|•])/u)
 const contact={}
 if(name&&!/\b(?:resume|curriculum|vitae|data|engineer|analyst|scientist|education|experience|university|college|software|machine|learning|skills)\b/i.test(name[0]))Object.assign(contact,{first:name[1],last:name[2]})
 const email=text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]
 if(email)contact.email=email
 const phone=text.match(/(?:^|[^\d])(?:\+?1[ .-]?)?\(?([2-9]\d{2})\)?[ .-]?([2-9]\d{2})[ .-]?(\d{4})(?!\d)/)
 if(phone)contact.phone=phone.slice(1).join('')
 for(const [key,pattern] of [['linkedin',/\blinkedin\.com\/in\/[\w%-]+(?:\.[\w%-]+)*/i],['github',/\bgithub\.com\/[a-z\d-]{1,39}(?=\/?(?:\s|$|[|,]))/i]]){
  const url=text.match(pattern)?.[0]
  if(url)contact[key]='https://'+url
 }
 const suggested=roles.map((role,i)=>{
  const n=indicators[i].filter(k=>found.includes(k)).length
  return {role,n:n+(new RegExp('\\b'+role+'\\b','i').test(text)?5:0)}
 }).filter(r=>r.n>=2).sort((a,b)=>b.n-a.n).slice(0,2).map(r=>r.role)
 return {found,contact,suggested,readable:text.length>=30}
}
export function compareSkills(found,listed){
 const set=new Set(found)
 return {shared:listed.filter(k=>set.has(k)),other:listed.filter(k=>!set.has(k))}
}
// A skill is evidence only if it occurs in this posting. No proficiency inference.
export function personalize(job,found){
 const listed=job.skillTags?JSON.parse(job.skillTags):extractSkills(job.title)
 const {shared,other}=compareSkills(found,listed)
 const stage=levelOf(job.title)
 const sponsor=String(job.risk||'').split(' ').includes('sponsor')&&!job.caution?'Check sponsorship restriction':''
 const score=Math.max(0,Math.min(99,(job.related?47:62)+(['entry','intern'].includes(stage)?8:0)+
  (job.evidence?4:0)+(listed.length?Math.round(14*shared.length/listed.length)+Math.min(12,4*shared.length):0)-(job.caution?35:0)))
 return {...job,shared,other,score,reason:[job.related?'Related role':'Target role',job.priority?'Priority employer':'',
  shared.length?(job.skillTags?'In resume and description · ':'In resume and title · ')+shared.join(', '):'',
  job.evidence,job.caution,sponsor].filter(Boolean).join(' · ')}
}
export function ordered(rows,now=Date.now()){
 return rows.slice().sort((a,b)=>Number(!!a.caution)-Number(!!b.caution)||recency(a,now)-recency(b,now)||byFreshness(a,b,now))
}
export function localDay(date=new Date()){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
export function phase(j){
 if(j.status==='closed'||j.status==='rejected'||j.status==='offer')return j.status
 if(j.status==='interview')return 'interview'
 if(['reported','submitted','confirmed'].includes(j.status))return 'applied'
 if(j.status==='review')return 'saved'
 return 'other'
}
export function due(j,day=localDay()){
 return !!j.followUp&&j.followUp<=day&&!['closed','rejected','offer'].includes(phase(j))
}
