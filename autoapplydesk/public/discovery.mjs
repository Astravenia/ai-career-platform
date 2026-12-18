import {DAY,byFreshness,recency,calendarDate} from './freshness.mjs'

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
// This list only consumes the signed-in user's already deduplicated
// recommendations. The application permit and supported channel are irrelevant.
export function recentDataJobs(current,previous=[],now=Date.now()){
 const unique=new Map()
 for(const j of [...current,...previous]){
  if(!j.id||unique.has(j.id)||j.skipped||j.receiptAt||j.status||j.stage||j.channel==='sandbox')continue
  if(j.seen!=null&&(j.seen>now||j.seen<=now-DAY))continue
  if(!jobFamilies(j.title).some(r=>['Data Analyst','Business Analyst','Data Scientist','Analytics Engineer','Data Engineer','Machine Learning Engineer'].includes(r)))continue
  unique.set(j.id,j)
 }
 return [...unique.values()]
}
export function dateMatches(j,range,now){
 if(!range)return true
 if(range==='unknown')return !j.published||!j.dated||j.published>now
 if(range==='1'&&/\.myworkdayjobs\.com\//i.test(j.url||''))return false
 if(range==='found')return !j.published&&!j.dated&&j.first_seen>now-DAY&&j.first_seen<=now
 if(!j.dated||!j.published||j.published>now)return false
 if(range==='calendar'){
  const day=calendarDate(j)
  return day===new Date(now).toISOString().slice(0,10)||day===new Date(now-DAY).toISOString().slice(0,10)
 }
 return now-j.published<Number(range)*DAY
}
export function searchJobs(rows,filters={},now=Date.now()){
 const chinese={'机器学习工程师':'machine learning engineer','数据科学家':'data scientist','数据分析师':'data analyst','数据分析':'data analyst','商业分析师':'business analyst','产品分析师':'product analyst','数据工程师':'data engineer','软件工程师':'software engineer','实习':'intern'}
 const textQuery=plain(String(filters.query||'').replace(/机器学习工程师|数据科学家|数据分析师|数据分析|商业分析师|产品分析师|数据工程师|软件工程师|实习/g,x=>' '+chinese[x]+' '))
 const timed=/\b(?:posted )?(?:in (?:the )?)?(?:past|last) 24 hours?$/
 const early=/^entry level\b/
 const terms=textQuery.replace(timed,'').replace(early,'').trim().split(' ').filter(Boolean)
 const location=plain(filters.location),earlyOnly=early.test(textQuery),dailyOnly=timed.test(textQuery)
 const results=rows.filter(j=>{
  if(!dateMatches(j,filters.days,now))return false
  if(dailyOnly&&!dateMatches(j,'1',now))return false
  if(earlyOnly&&levelOf(j.title)!=='entry')return false
  if(filters.noSenior&&filters.level!=='senior'&&levelOf(j.title)==='senior')return false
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
 if(filters.order==='opportunity')return results.sort((a,b)=>
  recency(a,now)-recency(b,now)||Number(!!a.caution)-Number(!!b.caution)||
  Number(!!a.explore)-Number(!!b.explore)||Number(!!a.related)-Number(!!b.related)||
  Number(levelOf(b.title)==='entry')-Number(levelOf(a.title)==='entry')||
  (b.published||b.first_seen||0)-(a.published||a.first_seen||0)||byFreshness(a,b,now))
 if(filters.order==='viewed')return results.sort((a,b)=>b.shown-a.shown)
 if(filters.order==='newest')return results.sort((a,b)=>(b.published||0)-(a.published||0))
 if(filters.order==='fit')return results.sort((a,b)=>b.score-a.score||byFreshness(a,b,now))
 return diverse(results.sort((a,b)=>byFreshness(a,b,now)),now)
}

// Only for the empty state of Fresh data jobs. Never use this list for
// eligibility or for the profile recommendation counts.
export function freshResults(pool,filters={},now=Date.now()){
 const matches=searchJobs(pool,filters,now)
 const query=plain(filters.query)
 const entry=/^entry level\b/
 if(matches.length||filters.level&&filters.level!=='entry'||filters.level!=='entry'&&!entry.test(query))return {matches,alternatives:[]}
 const related={...filters,level:'other',query:query.replace(entry,'').trim()}
 const alternatives=searchJobs(pool,related,now).filter(j=>
  !j.caution&&!/\b(?:expert|experienced|executive|mid[ -]?level|staff|iii|iv|ii|v|[2-9]|[0-9]+\+?\s*(?:years?|yrs?))\b/i.test(j.title))
 return {matches,alternatives}
}
