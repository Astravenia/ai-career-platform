import {duties} from '../public/duties.mjs'
import {sources,rank,jobLocation} from '../public/match.mjs'
import {hostedPlan,constraints,checks} from './hosted.mjs'
import {provider,upstreamSlug} from '../public/catalog.mjs'
import {hash} from './queue.mjs'
import {answerFor,noticeRules,kbra} from '../public/answers.mjs'
import {privacyField,validExplanation} from './privacy-options.mjs'
import {noticeVersion,inScope} from './notices.mjs'
export function target(job){
 const [board,id,...rest]=job.job.split(':')
 if(rest.length||!Object.hasOwn(sources,board)||sources[board]!==job.company||!/^[1-9]\d{2,14}$/.test(id))throw Error('changed')
 if(provider(board)!=='greenhouse')throw Error('changed')
 return {board,id,url:'https://job-boards.greenhouse.io/'+upstreamSlug(board)+'/jobs/'+id}
}
function hostedForm(url,board,id){
 try{
  const u=new URL(url)
  return ['https://job-boards.greenhouse.io','https://boards.greenhouse.io'].includes(u.origin) && u.pathname==='/'+board+'/jobs/'+id
 }catch{return false}
}
const clean=s=>String(s||'').replace(/\s+/g,' ').trim()
const personal=/\b(disability|veteran|ethnic|race|gender|sexual|citizenship|nationality|signature|legal notice|attest|agree|privacy|consent|certify|acknowledge|salary|compensation|government|conflict of interest|accommodation|background check|criminal|passport|ssn|social security|date of birth|terms of use|voluntary|disclose|recording|affirm|ai usage)\b/i
const unsupported='Open the employer form to complete a required declaration or unsupported field.'
export function makePlan(job,p,doc,extras={},verifiedVersion=""){
 const {board,id,url}=target(job)
 if(String(doc.id)!==id||clean(doc.title)!==clean(job.title)||clean(jobLocation(board,doc).slice(0,200))!==clean(job.location)||!rank({...job,evidence:duties(job.title,doc.content)},p,[]))throw Error('changed')
 const fields=[],manual=[]
 if(!p.first||!p.last||!p.phone)manual.push('Save your first name, last name and phone in Settings.')
 if(!Array.isArray(doc.questions))manual.push(unsupported)
 if(doc.data_compliance?.some(r=>r.requires_consent||r.requires_processing_consent||r.requires_retention_consent))manual.push('Review the required data consent on the employer site.')
 if(doc.compliance?.some(c=>c.questions?.some(q=>q.required)))manual.push('Complete the required compliance questions on the employer site.')
 const demographic=doc.demographic_questions?.questions?.filter(q=>q.required).map(q=>clean(q.label).slice(0,75))||[]
 if(demographic.length)manual.push('Complete required demographic questions on the employer site — '+demographic.slice(0,6).join(', ')+'.')
 const std={first_name:p.first,last_name:p.last,email:p.email,phone:p.phone,resume:'resume.pdf'}
 const labels={first_name:/^first name$/i,last_name:/^last name$/i,email:/^e-?mail( address)?$/i,phone:/^phone( number)?$/i,resume:/^resume(\/cv)?$/i}
 for(const q of doc.questions||[]){
  const f=q.fields?.[0]||{},name=f.name,label=clean(q.label).replace(/\s*\*$/,'')
  const policy=privacyField(board,q,p,extras)
  if(policy){
   if(fields.some(x=>x.name===name))manual.push(unsupported)
   else fields.push(policy)
   continue
  }
  let value='',source='profile',type=f.type,options=[]
  if(Object.hasOwn(std,name)&&labels[name].test(label))value=std[name]||''
  else if(Object.hasOwn(noticeRules,board)&&label===noticeRules[board].prompt&&q.required){
   const checkbox=board==='cloudflare'&&/^question_\d+\[\]$/.test(name)&&type==='multi_value_multi_select'
   const dropdown=board===kbra&&/^question_\d+$/.test(name)&&type==='multi_value_single_select'
   const choice=f.values?.[0]
   if(!validExplanation(board,q)||!(checkbox||dropdown)||q.fields.length!==1||f.values?.length!==1||choice.label!=='Acknowledge/Confirm'||!/^\d+$/.test(String(choice.value))||fields.some(x=>x.notice||x.name===name)){manual.push(unsupported);continue}
   const reuse=verifiedVersion&&verifiedVersion===p.notices?.[board]?.version&&inScope(board,job,p)
   fields.push({name,label,value:reuse||extras[name]===choice.label?choice.label:'',source:reuse?'profile':'answer',type:checkbox?'privacy':type,options:[choice.label],required:true,choice:String(choice.value),notice:board,canGroup:!!verifiedVersion&&inScope(board,job,p)})
   continue
  }
  else if(/^question_\d+(?:\[\])?$/.test(name)&&/\b(consent|privacy|affirmation|certify|agree|acknowledge|notice|data protection|personal data|personal information|read and|marketing communications)\b/i.test(label+' '+(q.description||''))){
   if(q.required)manual.push('Check employer declaration — '+label.slice(0,105))
   continue
  }
  else if(type==='multi_value_multi_select'&&/^question_\d+(?:\[\])?$/.test(name)&&label){
   if(q.required)manual.push('Select the applicable options on the employer site — '+label.slice(0,110))
   continue
  }
  else if(/^question_\d+$/.test(name)&&label){
   if(/^(linkedin( profile)?( url)?|linkedin profile link)$/i.test(label))value=p.linkedin||''
   else if(!q.required)continue
   else if(/^how did you hear about (?:this job|this role|us)\??$/i.test(label)&&type==='input_text')value='AutoApplyDesk via the company job board'
   else if(label==='Are you currently located in the US?'&&p.locatedUS&&type==='multi_value_single_select')value=p.locatedUS==='yes'?'Yes':'No'
   else if(p.employer&&type==='input_text'&&['Who is your current or most recent employer?','Please provide the name of your current (or most recent) company'].includes(label))value=p.employer
   else if(p.jobTitle&&type==='input_text'&&label==='What is your current or more recent job title?')value=p.jobTitle
   else if(/^how did you hear about (?:this job|this role|us)\??$/i.test(label)&&type==='multi_value_single_select'&&f.values?.some(v=>v.label==='Career Site'))value='Career Site'
   else if(answerFor(label,p,board)!==undefined&&q.fields.length===1){
    value=answerFor(label,p,board)
    if(!value){source='answer';value=typeof extras[name]==='string'?extras[name].trim().slice(0,2500):''}
   }
   else if(personal.test(label)||label.length>480){manual.push('Answer on the employer site — '+label.slice(0,110)+(label.length>110?'…':''));continue}
   else if(!/(without|other|only|restrictions|unrestricted|permanent|any employer|and will|and do you|canada|united kingdom|europe)/i.test(label)&&/^are you (currently |legally )*(authorized|eligible) to work in (the )?(u\.?s\.?a?\.?|united states( of america)?)\??$/i.test(label))value=p.work==='yes'?'Yes':'No'
   else if(/^(will|do) you\b.*\b(require|need)\b.*sponsor/i.test(label)&&/(now.*future|future.*now)/i.test(label)&&!/(without|not |canada|uk |other|currently hold|do you have|authorized|eligible|and are you|do you currently have)/i.test(label))value=p.sponsor==='yes'?'Yes':'No'
   else {source='answer';value=typeof extras[name]==='string'?extras[name].trim().slice(0,2500):''}
  }else{if(q.required)manual.push(unsupported);continue}
  if(!q.required&&!value)continue
  if(type==='multi_value_single_select'){
   options=(f.values||[]).map(v=>clean(v.label))
   if(!options.length||options.length>350){manual.push(unsupported);continue}
   if(!options.includes(value)){
    source='answer'
    value=typeof extras[name]==='string'&&options.includes(extras[name])?extras[name]:''
   }
  }else if(!['input_text','textarea'].includes(type)&&!(name==='resume'&&type==='input_file')){manual.push(unsupported);continue}
  if(!name||fields.some(x=>x.name===name)){manual.push(unsupported);continue}
  fields.push({name,label,value,type,source,options,required:!!q.required})
 }
 if(doc.location_questions?.some(q=>q.required)){
  fields.push({name:'location',label:'Current location',type:'location',value:p.home||'',source:'profile',required:true,options:[]})
  if(!p.home)manual.push('Save your current location in Settings.')
 }
 if(!['first_name','last_name','email','resume'].every(k=>fields.some(f=>f.name===k)))manual.push(unsupported)
 if(!p.work||p.work!=='yes')manual.push('Check work eligibility on the employer site.')
 manual.unshift(...checks(p,doc.content,doc.title))
 if(/(?:no|prohibit(?:s|ed)?|do not (?:use|permit)) (?:the use of )?(?:automated (?:tools|applications|submissions)|bots|ai (?:tools|assistance))/i.test(doc.content||''))manual.push('Check the employer’s application rules directly.')
 if(doc.absolute_url && !hostedForm(doc.absolute_url,upstreamSlug(board),id) || /^(stripe|airbnb)$/.test(board))manual.push('This company uses a custom form. Review the answers here and finish on its website.')
 return {fields,manual:[...new Set(manual)],ready:!manual.length&&fields.every(f=>!f.required||f.value),url,board}
}
export async function plan(job,p,extras={}){
 if(['lever','ashby'].includes(provider(job.job.split(':')[0]))){
  const {description,...result}=await hostedPlan(job,p)
  return {...result,signature:await hash(JSON.stringify([job.id,job.pdf,description,result]))}
 }
 const {board,id}=target(job)
 const res=await fetch('https://boards-api.greenhouse.io/v1/boards/'+upstreamSlug(board)+'/jobs/'+id+'?questions=true',{redirect:'manual',signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error(res.status===404?'closed':'feed')
 const doc=await res.json()
 const rule=Object.hasOwn(noticeRules,board)&&noticeRules[board]
 const version=rule&&doc.questions?.some(q=>clean(q.label).replace(/\s*\*$/,'')===rule.prompt)?await noticeVersion(board):''
 const result=makePlan(job,p,doc,extras,version)
 result.manual=[...new Set([...result.manual,...constraints(p,doc.content,doc.title)])]
 if(!doc.absolute_url||!doc.content)result.manual.push('Open the employer site to verify the posting.')
 if(result.manual.length)result.ready=false
 const signature=await hash(JSON.stringify([job.id,job.pdf,doc.title,doc.location.name,doc.content,doc.questions,doc.data_compliance,doc.location_questions,...(version?[version]:[])]))
 return {...result,signature,source:{first_published:doc.first_published,undated:doc.first_published==null&&!!doc.absolute_url&&!!doc.content,internal_job_id:doc.internal_job_id,requisition_id:doc.requisition_id}}
}
