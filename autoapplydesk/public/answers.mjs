import {sources} from './catalog.mjs'
// Only exact, supported meanings get saved answers. Never interpret an omitted answer as No.
export const kbra='krollbondratingagency'
export const immigration='require immigration sponsorship to attain or maintain your employment eligibility? This includes, for example: H-1B, E-3, TN, H4, CPT, STEM OPT, or any immigration work authorization requiring a written submission from the company to a government agency, or otherwise requiring the entry of the company as your immigration employer of record in government records.'
export const noticeRules={
 [kbra]:{
  company:'KBRA',
  prompt:'By clicking Submit Application, you acknowledge that you have read the KBRA Privacy Statement, KBRA Europe and UK Employee Data Privacy Notice, and Privacy Notice to California Employees, as applicable, as well as the Greenhouse Privacy Policy.',
  scope:'For New York applicants and roles only. I have read both linked notices. The separate California and Europe/UK notices do not apply to me.',
  links:[['KBRA Privacy Notice','https://www.kbra.com/legal/privacy-notice'],['Greenhouse Privacy Policy','https://www.greenhouse.com/privacy-policy']]
 },
 cloudflare:{
  company:'Cloudflare',
  prompt:"Please review and acknowledge Cloudflare's Candidate Privacy Policy (cloudflare.com/candidate-privacy-notice/).",
  scope:'I have read the Cloudflare Candidate Privacy Notice.',
  links:[['Candidate Privacy Notice','https://www.cloudflare.com/candidate-privacy-notice/']]
 }
}
export function sponsorAnswer(v){
 const {sponsorNow:a,sponsorFuture:b}=v
 if(a==='yes'||b==='yes')return 'yes'
 if(a==='no'&&b==='no')return 'no'
 return v.sponsor
}
export const yn=x=>x==='yes'?'Yes':x==='no'?'No':''
export const annual=x=>x?x.split('-').map(n=>'$'+Number(n).toLocaleString('en-US')).join('–'):''
export function savedAnswers(v){
 const out={includeDataEntry:v.includeDataEntry===true}
 out.analystSpecialties=v.analystSpecialties===true
 const employers=String(v.employers||'')
 if(employers.length>1500)throw Error('Use up to 1,500 characters for employers.')
 out.employers=employers.split(/[\n;]+/).map(s=>s.trim()).filter(Boolean).join('\n')
 out.fullHistory=v.fullHistory===true
 const never=String(v.neverEmployed||'')
 if(never.length>1500)throw Error('Use up to 1,500 characters for confirmed exceptions.')
 out.neverEmployed=never.split(/[\n;]+/).map(s=>s.trim()).filter(Boolean).join('\n')
 for(const k of ['sponsorNow','sponsorFuture','relocate','nyOffice','kbraReferred','kbraConflict'])out[k]=yn(v[k])?v[k]:''
 const line=(s,max)=>typeof s==='string'&&s.trim().length<=max?s.trim().replace(/\s+/g,' '):''
 for(const k of ['schoolName','studyField','graduation','gpa','github','experienceYears'])out[k]=line(v[k],140)
 for(const k of ['travel','hybrid'])out[k]=yn(v[k])?v[k]:''
 if(out.graduation&&!/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(out.graduation))throw Error('Use YYYY-MM for graduation.')
 if(out.gpa&&!/^(?:[0-3](?:\.\d{1,3})?|4(?:\.0{1,3})?)$/.test(out.gpa))throw Error('Use a GPA between 0 and 4.')
 if(out.github&&!/^https:\/\/github\.com\/[a-z0-9-]{1,39}\/?$/i.test(out.github))throw Error('Enter a GitHub profile URL.')
 if(out.experienceYears&&!/^(0|[1-9]\d?)$/.test(out.experienceYears))throw Error('Use whole years of professional experience.')
 out.availability=line(v.availability,120)
 out.preferredFirst=line(v.preferredFirst,55)
 out.adult=yn(v.adult)?v.adult:''
 out.postal=line(v.postal,12)
 if(out.postal&&!/^\d{5}(?:-\d{4})?$/.test(out.postal))throw Error('Enter a US ZIP code or leave it blank.')
 out.portfolio=line(v.portfolio,240)
 if(out.portfolio&&!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(out.portfolio))throw Error('Use a public HTTPS portfolio link.')
 for(const k of ['annualBase','annualTotal']){
  const raw=line(v[k],40)
  if(!raw)continue
  if(!/^\$?(?:\d{4,7}|\d{1,3}(?:,\d{3}){1,2})(?:\s*[-–]\s*\$?(?:\d{4,7}|\d{1,3}(?:,\d{3}){1,2}))?$/.test(raw))throw Error('Enter annual USD as 85000 or 80000-90000.')
  const ns=raw.replace(/[,$ ]/g,'').split(/[-–]/).map(Number)
  if(ns[0]<1000||ns[1]<ns[0])throw Error('Check the order and size of your pay range.')
  out[k]=ns.join('-')
 }
 if(out.kbraReferred==='yes')out.kbraReferrer=line(v.kbraReferrer,100)
 if(out.kbraConflict==='yes')out.kbraDisclosure=line(v.kbraDisclosure,600)
 return out
}
export function answerFor(label,p,board){
 const company=Object.hasOwn(sources,board)?sources[board]:''
 const past=label.match(/^(?:have you (?:ever |previously )?worked (?:for|at)|have you (?:ever |previously )?been employed by|were you previously employed by) (.+?)(?: before| in the past)?\??$/i)
 if(company&&past&&past[1].toLowerCase()===company.toLowerCase()){
  const clean=x=>String(x||'').trim().toLowerCase().replace(/[.,]/g,'').replace(/\s+(?:inc|llc|corp|ltd|corporation)$/,'').trim()
  const entries=[p.employer,...String(p.employers||'').split('\n')].map(clean).filter(Boolean)
  const key=clean(company)
  if(!key)return ''
  const denied=String(p.neverEmployed||'').split('\n').map(clean).includes(key)
  if(entries.includes(key))return denied?'':'Yes'
  if(entries.some(s=>s.includes(key)||key.includes(s)))return ''
  return denied||p.fullHistory===true?'No':''
 }
 const key=label.trim().replace(/[?:*]+$/,'').trim().toLowerCase()
 const common={
 'your linkedin profile url':'linkedin','link to linkedin profile':'linkedin','please provide your linkedin url':'linkedin',
 'please provide your github url':'github','github profile link':'github','link to github profile':'github',
 'link to your portfolio':'portfolio','please provide your portfolio url':'portfolio',
 'current or most recent employer':'employer','name of your current or most recent employer':'employer',
 'current or most recent job title':'jobTitle','most recent job title':'jobTitle',
 'what is the name of your university':'schoolName','college or university name':'schoolName',
 'what was your major':'studyField','your field of study':'studyField','area of study':'studyField',
 'when are you available to start work':'availability','how soon can you start':'availability',
 'total years of professional experience':'experienceYears'}
 if(Object.hasOwn(common,key))return p[common[key]]||''
 const map={'college or university':'schoolName','university':'schoolName','school name':'schoolName','college/university':'schoolName','name of university':'schoolName','field of study':'studyField','major':'studyField','gpa':'gpa','gpa (4.0 scale)':'gpa','github':'github','github url':'github','github profile':'github','github profile url':'github','years of professional experience':'experienceYears','how many years of professional experience do you have':'experienceYears'}
 if(Object.hasOwn(map,key))return p[map[key]]||''
 if(key==='graduation year'||key==='year of graduation')return p.graduation?.slice(0,4)||''
 if(key==='are you willing to travel for work')return yn(p.travel)
 if(key==='are you open to hybrid work')return yn(p.hybrid)
 if(/^(?:would you consider relocation|are you open to relocation|are you willing to relocate for this (role|position))$/.test(key))return yn(p.relocate)
 if(/^preferred first name$/i.test(label))return p.preferredFirst||''
 if(/^are you at least 18 years of age\??$/i.test(label))return yn(p.adult)
 if(/^who is your current or previous employer\??$/i.test(label))return p.employer||''
 if(/^what is your current or previous job title\??$/i.test(label))return p.jobTitle||''
 if(p.locatedUS==='yes'){
  if(/^(?:current )?zip code$/i.test(label))return p.postal||''
  const parts=p.home?.match(/^([A-Za-z .'-]+),\s*([A-Za-z ]+)(?:,\s*(?:USA|United States))?$/i)
  if(parts&&/^(?:current )?city$/i.test(label))return parts[1].trim()
  if(parts&&/^(?:current )?state$/i.test(label))return parts[2].trim()
 }
 if(board===kbra){
  if(label==='Do you '+immigration)return yn(p.sponsorNow)
  if(label==='Will you in the future '+immigration)return yn(p.sponsorFuture)
  if(label==='Were you referred by a current KBRA employee? If yes, then please indicate the specific KBRA employee. If no, then please say N/A.')return p.kbraReferred==='no'?'N/A':p.kbraReferred==='yes'?p.kbraReferrer||'':''
  if(label==='Please disclose any outside business activities in which you participate that may present a possibility of conflict of interest to KBRA.')return p.kbraConflict==='no'?'None':p.kbraConflict==='yes'?p.kbraDisclosure||'':''
 }
 if(/^(?:how soon are you available to start(?: a new role)?|when (?:can|could) you start(?: work)?|what is your availability to start)\??$/i.test(label))return p.availability||''
 if(/^(?:are you (?:willing|open) to relocate|would you be (?:willing|open) to relocate)\??$/i.test(label))return yn(p.relocate)
 if(/^are you willing to work in our new york(?: city)? office\??$/i.test(label))return yn(p.nyOffice)
 if(/^(?:do you (?:currently )?(?:require|need) (?:visa |employment )?sponsorship(?: now)?|will you require (?:visa |employment )?sponsorship now)\??$/i.test(label))return yn(p.sponsorNow)
 if(/^will you (?:in the future (?:require|need) (?:visa |employment )?sponsorship|(?:require|need) (?:visa |employment )?sponsorship in the future)\??$/i.test(label))return yn(p.sponsorFuture)
 if(/^(?:portfolio(?: url| link| website)?|personal website|website url)$/i.test(label))return p.portfolio||''
 if(label==='What are your base salary expectations and total compensation expectations? (Please specify and please provide a number or range)')return p.annualBase&&p.annualTotal?'Annual base: '+annual(p.annualBase)+' USD. Total compensation: '+annual(p.annualTotal)+' USD per year.':''
 if(/^(?:what (?:is your (?:expected|desired) (?:annual )?base salary|are your (?:annual )?base salary expectations)|(?:expected|desired) (?:annual )?base salary)(?: in usd| \(usd\))?\??$/i.test(label))return annual(p.annualBase)
 if(/^what are your (?:annual )?total compensation expectations(?: in usd| \(usd\))?\??$/i.test(label))return annual(p.annualTotal)
}
