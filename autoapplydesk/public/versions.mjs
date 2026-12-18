import {jobFamilies} from './discovery.mjs'
import {personalize,extractSkills} from './student.mjs'
import {DAY,calendarDate,workdayListing} from './freshness.mjs'

export const tracks={DS:'Data Scientist',MLE:'Machine Learning Engineer',DA:'Data Analyst'}
const cues={DS:['Python','R','A/B testing','SQL','Spark'],MLE:['PyTorch','TensorFlow','Python','AWS','Spark'],DA:['SQL','Tableau','Power BI','Excel','Looker']}
export function activeFiles(files,current){
 const seen=new Set()
 return files.filter(f=>{
  if(!f.track)return f.id===current
  if(seen.has(f.track))return false
  seen.add(f.track)
  return true
 }).map(f=>({...f,found:JSON.parse(f.skills)}))
}
export function compareVersions(job,files,current){
 const families=jobFamilies(job.title)
 const track=/\b(?:ml|machine learning|ai) engineer/i.test(job.title)?'MLE':/\bdata scien/i.test(job.title)?'DS':Object.keys(tracks).find(k=>families.includes(tracks[k]))||(families.includes('Business Analyst')?'DA':'')
 const description=job.skillTags?JSON.parse(job.skillTags):[]
 const listed=description.length?description:extractSkills(job.title)
 const set=new Set(listed)
 return files.map(f=>{
  const shared=f.found.filter(s=>set.has(s))
  const role=!!track&&track===f.track
  const related=track?f.found.filter(s=>cues[track].includes(s)):[]
  // Verified keywords carry more weight than the student's chosen track.
  const points=listed.length?Math.round(76*shared.length/listed.length)+(role?18:0)+Math.min(6,related.length*2):(role?30:0)+related.length*4
  return {id:f.id,track:f.track,filename:f.filename,points,role,shared,other:listed.filter(k=>!f.found.includes(k)),source:description.length?'description':listed.length?'title':'role',related}
 }).sort((a,b)=>b.points-a.points||Number(b.id===current)-Number(a.id===current)||a.id.localeCompare(b.id))
}
export function chooseVersion(job,files,current){
 if(!files.length)return job
 const [best,second]=compareVersions(job,files,current)
 const match=job.explore?job:personalize({...job,skillTags:best.source==='description'?job.skillTags:null},files.find(f=>f.id===best.id).found)
 return {...match,pdf:best.id,shared:best.shared,other:best.other,source:best.source,roleFit:best.role,tied:best.points===second?.points}
}
export function postAge(j,now=Date.now()){
 if(!j.dated||!(j.published>0&&j.published<=now))return 'unknown'
 const age=now-j.published
 if(age<DAY&&!workdayListing(j))return 'day'
 if(age<7*DAY)return 'week'
 if(age<30*DAY)return 'month'
 return 'older'
}
export function postLabel(j,zh=true,now=Date.now()){
 const k=postAge(j,now)
 const word=zh?{day:'24 小时内发布',week:'7 天内发布',month:'30 天内发布',older:'发布已满 30 天',unknown:'发布时间未知'}:{day:'Posted within 24h',week:'Posted within 7 days',month:'Posted within 30 days',older:'Posted 30+ days ago',unknown:'Posting date unknown'}
 if(k==='unknown'&&j.first_seen>now-DAY&&j.first_seen<=now)return word[k]+(zh?' · 24 小时内发现':' · Found within 24h')
 return word[k]+(k!=='unknown'&&workdayListing(j)?' · '+calendarDate(j):'')
}
// Keep high-ranked employers first but interleave rounds across the first page.
export function companyMix(rows){
 const first=[],more=[],counts=new Map()
 for(const row of rows){
  const k=String(row.company).normalize('NFKC').toLowerCase().trim()
  const n=counts.get(k)||0
  counts.set(k,n+1)
  if(!n)first.push(row)
  else more.push({row,n})
 }
 // Give new employers room above the fold without hiding other openings.
 const take=Math.min(12,first.length)
 return [...first.slice(0,take),...more.filter(x=>x.n===1).slice(0,take).map(x=>x.row),...first.slice(take),...more.filter(x=>x.n===1).slice(take).map(x=>x.row),...more.filter(x=>x.n>1).sort((a,b)=>a.n-b.n).map(x=>x.row)]
}
