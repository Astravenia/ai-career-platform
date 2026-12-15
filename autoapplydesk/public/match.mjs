import {sources,validJobKey,greenhouseLink,provider} from './catalog.mjs'
import {businessTitle,analystTitle} from './duties.mjs'
import {jobFamilies} from './discovery.mjs'
export {sources} from './catalog.mjs'
export const roles=['Data Analyst','Data Scientist','Business Analyst','Analytics Engineer','Machine Learning Engineer','Data Engineer','Software Engineer'];
export const skills=['SQL','Python','R','Tableau','Excel','Power BI','Spark','Looker','dbt','AWS','PyTorch','TensorFlow','Snowflake','Java','React','TypeScript','Go','A/B testing'];
const synonyms={'Machine Learning Engineer':/machine learning engineer|ml engineer/i,'Software Engineer':/software engineer|backend engineer|frontend engineer|full stack engineer/i};
const stateCode=/,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)(?:$|[ ,(·-])/
export function locationOK(s){
 if(!s)return false
 if(/\b(?:London, UK|Costa Rica|New Zealand|United Arab Emirates|Philippines|Argentina|Brazil|Colombia|Ireland|Netherlands|Spain|Poland)\b/i.test(s)&&!/\b(?:US|USA|United States)\b/i.test(s))return false
 if(/\b(?:United States|USA|US)\b|U\.S\./i.test(s))return true
 if(/\b(?:Canada|United Kingdom|Australia|India|Germany|France|Mexico City|Ontario|British Columbia)\b/i.test(s))return false
 if(stateCode.test(s)||/\b(?:Alabama|Alaska|Arizona|Arkansas|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington State|Wisconsin|Wyoming|Philadelphia|Raleigh|Durham|Houston|Charlotte|Minneapolis|Salt Lake City|Nashville|San Diego|Pittsburgh|Irvine|San Antonio|Santa Clara|Phoenix|Redmond|Boulder|Indianapolis|Baltimore|Columbus|Cincinnati|Kansas City|Bentonville|Detroit|Milwaukee|Reston|Arlington|Las Vegas)\b/i.test(s))return true
 return /\b(US|USA|United States|New York|NYC|San Francisco|SF|Seattle|Chicago|Boston|California|Los Angeles|Austin|Denver|Atlanta|San Jose|Washington DC|Palo Alto|Mountain View|San Mateo|Miami|Bellevue|Sunnyvale|Portland|Dallas|Menlo Park|South San Francisco|Bay Area)\b/i.test(s);
}
// Check the lower bound of an explicit experience requirement in the title.
// Ranges beginning at 0 or 1 and clearly optional tenure remain discoverable.
const words=title=>String(title||'').replace(/[–—,_:/()&-]/g,' ').replace(/\s+/g,' ').trim()
// The same specialty may occur before or after "Data Analyst". A direct
// substring match must not skip a user's description requirement.
const specialty='(?:product|operations|sales operations|revenue operations|business intelligence|bi|people|marketing|growth|risk|fraud|credit|pricing|finance|financial|insights|reporting|strategy|supply chain|research|commercial|performance)'
const mixed=new RegExp('\\b'+specialty+' data analysts?\\b|\\bdata analysts? (?:i |ii |1 |2 )?'+specialty+'\\b','i')
const specialtyDataTitle=title=>mixed.test(words(title))
export function dataTrack(p){
 return p?.filters?.dataTrack===true&&p.level==='graduate'&&p.roles?.some(r=>['Data Analyst','Data Scientist','Business Analyst'].includes(r))
}
export function trackTitle(title){
 return /\bdata (?:analysts?|scientists?)\b/i.test(title)||businessTitle(title)||analystTitle(title)
}
export function graduateTenure(title,minimum=2){
 const ranges=/\b(\d{1,2})\s*(?:\+|(?:[-–—]|to)\s*\d{1,2})?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)\b/gi
 for(const m of String(title||'').matchAll(ranges)){
  const before=title.slice(0,m.index),after=title.slice(m.index+m[0].length)
  if(/\b(?:preferred|optional|up to|maximum|max)\s*[:\-]?\s*$/i.test(before)||/^\s*(?:is\s+)?(?:preferred|optional|a plus|nice to have)\b/i.test(after))continue
  if(Number(m[1])>=minimum)return true
 }
 return false
}
export function rank(j,p,found=[],discovery=false){
 if(p.filters?.excluded?.includes(j.company))return null;
 let direct=p.roles.find(r=>(synonyms[r]||new RegExp('\\b'+r+'s?\\b','i')).test(j.title));
 const broad=dataTrack(p)
 const core=broad&&(/\bdata scientists?\b/i.test(j.title)?'Data Scientist':/\bdata analysts?\b/i.test(j.title)?'Data Analyst':businessTitle(j.title)?'Business Analyst':null)
 if(!direct&&core)direct=core
 const relatedAnalyst=p.includeDataEntry===true&&p.roles.includes('Data Analyst')&&/\bdata (?:entry|monitoring|quality) analysts?\b/i.test(j.title)
 if(!direct&&relatedAnalyst)direct='Data Analyst'
 if(!broad&&!direct&&p.analystSpecialties===true&&!p.filters?.analystDuties&&p.roles.includes('Data Analyst')&&/\b(?:product|operations|business intelligence|reporting|revenue operations|customer insights|consumer insights|marketing analytics|fraud|credit risk|pricing|growth|analytics|risk data|financial data) analyst\b/i.test(j.title))direct='Data Analyst'
 if(broad&&direct&&specialtyDataTitle(j.title))direct=undefined
 // A dual-role search with the explicit duty filter must not bypass it.
 if(!broad&&direct==='Business Analyst'&&businessTitle(j.title)&&p.roles.includes('Data Analyst')&&p.filters?.analystDuties===true)direct=undefined
 const evidence=!!j.evidence&&analystTitle(j.title)&&(broad||p.roles.includes('Data Analyst'))
 const dutyMatch=!direct&&evidence&&(broad||p.filters?.analystDuties===true)
 if(dutyMatch)direct='Data Analyst'
 const role=direct||(discovery&&jobFamilies(j.title).find(r=>p.roles.includes(r)))
 if(!role||!locationOK(j.location))return null;
 const internship=/\b(?:interns?|internships?|co[- ]?op)\b/i.test(j.title);
 const junior=/\b(?:university grad|new grad|entry.level|early career|recent grad|campus hire)/i.test(j.title);
 const degree=/\bhigh school\b/i.test(j.title)?'school':/\b(?:ph\.?\s?d|doctoral|doctorate)\b/i.test(j.title)?'phd':/\bmaster(?:['’]?s)?\b/i.test(j.title)?'master':/\bbachelor(?:['’]?s)?\b/i.test(j.title)?'bachelor':null;
 if(degree&&p.degree!==degree)return null;
 if((p.level==='intern')!==internship)return null;
 const senior=/\b(senior|sr|staff|principal|director|lead|manager|head|vp|vice president|distinguished|managing partner|vice[- ]president|executive director)\b/i.test(j.title);
 if(p.level!=='experienced'&&senior||p.level==='experienced'&&junior)return null;
 const remote=/remote/i.test(j.location),city=p.city&&j.location.toLowerCase().includes(p.city.toLowerCase());
 if(p.remote==='only'&&!remote||p.city&&!city&&!(remote&&p.remote!=='office')||p.remote==='office'&&remote&&!city&&!j.location.includes(','))return null;
 const key=role.includes('Analyst')?['SQL','Excel','Power BI','Tableau','Python','Looker']:role==='Software Engineer'?['TypeScript','React','Python','Go','Java']:['SQL','Python','R','dbt','PyTorch','TensorFlow','Spark','AWS','Snowflake'];
 const related=found.filter(v=>key.includes(v)).slice(0,3);
 const risks=String(j.risk||'').split(' ')
 const inTrack=!!(broad&&direct&&trackTitle(j.title))
 const caution=risks.includes('restrictions')?'Employer restrictions':p.sponsor==='yes'&&risks.includes('sponsor')?'Sponsorship restriction':p.level==='graduate'&&(risks.includes('experience')||(!inTrack&&risks.includes('two-years'))||graduateTenure(j.title,inTrack?3:2))?'Experience requirement':''
 const labels=[role,city?p.city:remote?'US remote':'United States',...related];
 const priority=p.filters?.priority?.includes(j.company)||false;
 if(evidence)labels.push('Job description evidence · '+j.evidence)
 if(caution)labels.push(caution)
 if(priority)labels.unshift('Priority');
 if(!direct)labels.unshift('Related role')
 return {...j,priority,caution,dutyMatch,inTrack,related:!direct,score:Math.min(99,(evidence?5:0)+(direct?67:59)+(city?10:6)+(junior&&p.level!=='experienced'?8:0)+related.length*5),reason:labels.join(' · ')};
}
export function shortlist(jobs,p,found){return jobs.map(j=>rank(j,p,found)).filter(Boolean).sort((a,b)=>Number(b.priority)-Number(a.priority)||b.score-a.score||a.title.localeCompare(b.title))}
export function jobLocation(board,j){
 const label=j.location?.name||''
 if(board!=='cloudflare')return label
 const cities=j.metadata?.find(x=>x.name==='Job Posting Location')?.value
 return Array.isArray(cities)?cities.filter(locationOK).map(String).join(' · ')+(cities.some(locationOK)?' ('+label+')':''):label
}
export function boardJobs(board,rows){
 return rows.filter(j=>validJobKey(board+':'+j.id)&&j.title&&locationOK(jobLocation(board,j))&&(jobFamilies(j.title).length||roles.some(r=>(synonyms[r]||new RegExp(r,'i')).test(j.title)))).map(j=>({
 id:board+':'+j.id,company:sources[board],title:j.title.slice(0,180),location:jobLocation(board,j).slice(0,200),
 url:provider(board)==='greenhouse'?greenhouseLink(board,j):j.publicUrl
 }))
}
