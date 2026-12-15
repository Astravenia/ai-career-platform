// Compact local nearest-neighbor model. Unknown, sensitive or compound questions
// abstain. Its suggestions are for human review and never feed the submit guard.
const examples={
 schoolName:['Which university did you attend','Where did you attend college','What is the name of your university','College or university name','Name of school attended'],
 studyField:['What was your major','What did you study','Your primary field of study','What was your degree major'],
 portfolio:['Provide a link to your portfolio','What is your portfolio URL','Personal website link'],
 github:['Provide a link to your GitHub profile','Your GitHub profile URL','Please share your GitHub'],
 linkedin:['Link to LinkedIn profile','Please provide your LinkedIn URL','LinkedIn page'],
 jobTitle:['Most recent job title','What is your current job title','Current or most recent position title'],
 employer:['Your current employer name','Name of your most recent employer','Your most recent company'],
 availability:['How soon can you start','When are you available to start work','Earliest available start date']}
const words=s=>new Set((s.toLowerCase().match(/[a-z0-9]+/g)||[]).filter(t=>!'i you your are was what did can please is the a an to of or do provide us'.split(' ').includes(t)))
const docs=Object.entries(examples).flatMap(([key,list])=>list.map(s=>({key,set:words(s)})))
const weight=t=>1+Math.log((docs.length+1)/(1+docs.filter(d=>d.set.has(t)).length))
export function suggest(label,p){
 if(label.length>110||/\band\b|[;&\/]|\b(not|except|salary|previously|sponsor\w*|work authorization|visa|consent|agree|years|gpa|certify|confirm|race|disability|gender|veteran|ethnic|legal|read|citizen\w*|other|without|reference|manager|why|project|repository|example|explain|describe|notice|application|first|second|expected|desired|date of birth|graduation)\b/i.test(label))return
 const query=words(label)
 if(!query.size)return
 const len=set=>Math.sqrt([...set].reduce((n,t)=>n+weight(t)**2,0))
 const scores={}
 for(const {key,set} of docs){
  const dot=[...set].reduce((n,t)=>n+(query.has(t)?weight(t)**2:0),0)
  scores[key]=Math.max(scores[key]||0,dot/(len(set)*len(query)))
 }
 const [[key,best],[,second]]=Object.entries(scores).sort((a,b)=>b[1]-a[1])
 if(best<0.68||best-second<0.15||!p?.[key])return
 return {key,value:String(p[key])}
}
export function coverLetter(row,lines,jd,p){
 const tokens=s=>new Set((s.toLowerCase().match(/[a-z][a-z0-9+#.-]{1,}/g)||[]).map(w=>w.replace(/[.-]+$/,'')).filter(w=>!'the and for with from this that will are your ours team has role over have about their work you job our into can who all more in of or on to as at by an is we be for it'.split(' ').includes(w)))
 const ref=tokens(jd+' '+row.title)
 const hits=[...new Set(lines.map(s=>s.trim()).filter(s=>/^[•●▪◦\-–*]\s+\S/.test(s)&&s.length>=26&&s.length<=320&&!/@|https?:|(?:\d[ -]?){9}/i.test(s)).map(s=>s.slice(1).trim()))].map(s=>({s,n:[...tokens(s)].filter(t=>ref.has(t)).length})).filter(r=>r.n>0).sort((a,b)=>b.n-a.n).slice(0,2)
 if(!jd.trim()||!hits.length)return ''
 const name=[p?.first,p?.last].filter(Boolean).join(' ')||p?.name||''
 return ['Dear '+row.company+' Hiring Team,','I am applying for the '+row.title+' position at '+row.company+'. I would like to highlight '+(hits.length===1?'one example':'two examples')+' of my work that relate to the role.',hits.map(r=>'• '+r.s).join('\n'),'I would welcome the opportunity to discuss this work and learn more about the priorities your team has for the '+row.title+' role. Thank you for considering my application.','Best regards,\n'+name].join('\n\n')
}
