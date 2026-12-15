import {DAY,byFreshness,recency} from './freshness.mjs'

import {analystTitle} from './duties.mjs'
// A related title alone never authorizes a duty-based match.
const families = {
 'Data Analyst': /\b(?:data analy(?:st|tics)|analytics? (?:associate|analyst|specialist|consultant|intern)|(?:product|marketing|growth|risk|fraud|pricing|operations|customer|credit|supply chain|insights?|reporting|research|strategy|business intelligence|bi|financial|quantitative|healthcare) (?:data )?analyst|analyst.{0,24}(?:analytics|data|insights|intelligence)|business intelligence|decision support|(?:fraud intelligence|customer performance|commercial|surveillance data entry|operations process|talent strategy) analyst|insights? analyst|bi developer|product analytics|marketing analytics|growth analytics)\b/i,
 'Business Analyst': /\b(?:business (?:systems? |operations? |process |strategy )?analyst|business intelligence|business operations|revenue operations|sales operations|strategy (?:&|and) operations|operations analyst|financial analyst|business analytics|bizops)\b/i,
 'Data Scientist': /\b(?:data scien(?:ce|tists?)|decision scien(?:ce|tist)|applied scien(?:ce|tist)|research scien(?:ce|tist)|quantitative (?:analyst|researcher)|statistician|biostatistician|economist|experimentation|causal inference|econometrics|forecasting|operations research|product analytics|machine learning scientist)\b/i,
 'Analytics Engineer': /\b(?:analytics? engineer|analytics? developer|bi engineer|business intelligence (?:engineer|developer)|data modeler|data warehouse|dbt developer|analytics? platform)\b/i,
 'Data Engineer': /\b(?:data (?:platform |infrastructure |pipeline |warehouse |integration )?engineer|data engineering|etl (?:developer|engineer)|data architect|big data|data infrastructure|data platform|database engineer)\b/i,
 'Machine Learning Engineer': /\b(?:ml|ai|machine learning|applied ai|deep learning|computer vision|nlp|llm|generative ai|mlops|ai\/ml)\b.{0,36}\b(?:engineer(?:ing)?|scientist|researcher|intern)\b|\b(?:engineer|intern|researcher).{0,32}\b(?:ml|ai|machine learning|nlp|llms?|computer vision|mlops)\b/i,
 'Software Engineer': /\b(?:software (?:developer|engineer(?:ing)?)|(?:back[ -]?end|full[ -]?stack|front[ -]?end|platform|infrastructure|mobile|site reliability|cloud|devops|ios|android|web|founding|product) (?:developer|engineer)|swe|sre)\b/i
}
export function jobFamilies(title){
 return Object.keys(families).filter(role=>families[role].test(title)||(role==='Data Analyst'&&analystTitle(title)))
}
export function levelOf(title){
 if(/\b(?:interns?|internships?|co[- ]?op)\b/i.test(title)) return 'intern'
 if(/\b(?:senior|sr|staff|principal|director|lead|manager|head|vp|distinguished)\b/i.test(title)) return 'senior'
 if(/\b(?:junior|jr|new grad|recent grad|early career|entry.level|university grad|graduate|campus hire|associate)\b/i.test(title)) return 'entry'
 return 'other'
}
function diverse(jobs,now){
 const counts=new Map()
 return jobs.map((job,index)=>{
  const key=recency(job,now)+'|'+Number(!!job.priority)+'|'+job.company
  const turn=counts.get(key)||0
  counts.set(key,turn+1)
  return {job,index,turn}
 }).sort((a,b)=>recency(a.job,now)-recency(b.job,now)||Number(!!b.job.priority)-Number(!!a.job.priority)||a.turn-b.turn||Number(!!b.job.focus)-Number(!!a.job.focus)||a.index-b.index).map(row=>row.job)
}
const plain=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,' ').trim()
const aliases={ds:'data scientist',da:'data analyst',ba:'business analyst',mle:'machine learning engineer',swe:'software engineer',de:'data engineer',bi:'business intelligence',ml:'machine learning'}
export function searchJobs(rows,filters={},now=Date.now()){
 const terms=plain(filters.query).split(' ').filter(Boolean)
 const location=plain(filters.location)
 const results=rows.filter(j=>{
  if(filters.days && (!j.dated || !j.published || now-j.published>=Number(filters.days)*DAY))return false
  if(filters.duties&&!j.evidence)return false
  if(filters.remote && !/\bremote\b/i.test(j.location))return false
  if(location){
   const place=plain(j.location)
   if(location.length===2?!place.split(' ').includes(location):!place.includes(location))return false
  }
  if(filters.level && filters.level!==levelOf(j.title))return false
  if(filters.focus && !j.focus)return false
  if(filters.role && !jobFamilies(j.title).includes(filters.role))return false
  if(!terms.length)return true
  const text=plain([j.company,j.title,j.location,j.evidence,...jobFamilies(j.title)].join(' '))
  return terms.every(term=>(aliases[term]&&text.includes(aliases[term]))||(' '+text+' ').includes(' '+term+' ')||term.length>2&&text.includes(term))
 })
 if(filters.order==='viewed')return results.sort((a,b)=>b.shown-a.shown)
 if(filters.order==='newest')return results.sort((a,b)=>(b.published||0)-(a.published||0))
 if(filters.order==='fit')return results.sort((a,b)=>b.score-a.score||byFreshness(a,b,now))
 return diverse(results.sort((a,b)=>byFreshness(a,b,now)),now)
}
