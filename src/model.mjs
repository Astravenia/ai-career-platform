export function keywords(s){return [...new Set(String(s).toLowerCase().match(/[a-z][a-z0-9+#.:-]*/g)||[])].filter(w=>w.length>1&&!["and","the","with","for","from","are","our","you","your","will","have","has","this","that","to","of","in","is","on","an","as","be","or","at","by","we","it","a"].includes(w))}

export function matchJob(job,resume){const terms=keywords(job.skills||job.description),available=new Set(keywords(resume));const matched=terms.filter(x=>available.has(x));return {score:terms.length?Math.round(100*matched.length/terms.length):null,matched,missing:terms.filter(x=>!available.has(x))}}

export function tailorResume(resume,job){const terms=new Set(keywords(job.skills||job.description));const lines=String(resume).split(/\r?\n/);const blocks=[];let start=0;while(start<lines.length){if(!/^\s*[-*•]\s+/.test(lines[start])){blocks.push(lines[start++]);continue}let end=start;while(end<lines.length&&/^\s*[-*•]\s+/.test(lines[end]))end++;const ordered=lines.slice(start,end).map((line,i)=>({line,i,score:keywords(line).filter(k=>terms.has(k)).length})).sort((a,b)=>b.score-a.score||a.i-b.i);blocks.push(...ordered.map(x=>x.line));start=end}return blocks.join("\n")}

export function normalizeJob(input){const company=String(input.company||"").trim(),title=String(input.title||"").trim(),description=String(input.description||"").trim(),skills=String(input.skills||"").trim();if(!company||!title||!description)throw Error("Company, title and job description are required.");let url="";if(input.url){const parsed=new URL(input.url);if(!["https:","http:"].includes(parsed.protocol)||parsed.username||parsed.password)throw Error("Use a public HTTP(S) job URL.");parsed.hash="";url=parsed.href}return {company,title,description,skills,url}}

export function sameJob(a,b){return Boolean(a.url&&b.url&&a.url===b.url)||[a.company,a.title,a.description].map(x=>x.trim().toLowerCase()).join("\n")===[b.company,b.title,b.description].map(x=>x.trim().toLowerCase()).join("\n")}

export function transition(entry,status,now){if(!["prepared","submitted","interview","offer","rejected","withdrawn"].includes(status))throw Error("Invalid status");return {...entry,status,history:[...entry.history,{status,at:now}]}}

export function createRecord(job,original,preview,now,id){if(!String(original).trim()||!String(preview).trim())throw Error("A resume and preview are required.");return {id,job:{...job},originalResume:original,resume:preview,status:"prepared",createdAt:now,history:[{status:"prepared",at:now}]}}
export const demoJobs=[
  {
    "company": "Example Analytics (demo)",
    "title": "Product Data Scientist",
    "description": "Design experiments and analyze product metrics using SQL and Python.",
    "skills": "SQL Python experimentation statistics",
    "url": ""
  },
  {
    "company": "Example AI (demo)",
    "title": "Machine Learning Engineer",
    "description": "Develop evaluation pipelines and deploy machine learning models.",
    "skills": "Python machine learning evaluation deployment",
    "url": ""
  }
];
