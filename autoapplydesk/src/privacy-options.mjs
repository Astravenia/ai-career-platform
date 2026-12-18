import {processingPolicies} from '../public/privacy-options.mjs'
import {noticeRules} from '../public/answers.mjs'

const compact=s=>String(s||'').replace(/\s+/g,' ').trim()
export function linkOnly(description,url,title){
 const match=compact(description).match(/^<p>\s*<a href="([^"]+)"(?: (?:target="_blank"|rel="noopener"|data-saferedirecturl="[^"]*"))*>\s*([^<>]+)<\/a>\s*<\/p>$/)
 return !!match&&match[1]===url&&compact(match[2])===title
}
export function validExplanation(board,q){
 if(!compact(q.description))return true
 return board==='cloudflare'&&linkOnly(q.description,noticeRules.cloudflare.links[0][1],'Candidate Privacy Policy')
}
const narrow=new Set([
 'I consent to the processing of my personal data solely for the purpose of evaluating this application.',
 'I consent to the processing of my personal data for the sole purpose of evaluating my application.',
 'Do you consent to the processing of your personal data solely for the purpose of evaluating this application?'
])
const ads='You can choose to receive recruitment marketing communications from us, including updates on job opportunities, career advice, and recruitment events. Select yes if you wish to receive email communications from our recruitment team. You can update your preferences or withdraw consent at any time. To learn more about how we handle your personal data including your rights, and how to opt out of marketing please visit ouhttps://sharkninja.com/candidate-privacy-notice/'
const sms='SMS Consent: Do you agree to receive mobile messages from us in relation to this job application? Message frequency varies. Message and data rates may apply. Reply STOP to opt-out of future messaging. Reply HELP for help. View our Privacy & SMS Policy: https://cpisecurity.com/privacy-policy/'
export function privacyField(board,q,p,extras={}){
 if(!q.required||q.fields?.length!==1)return null
 const field=q.fields[0],name=field.name,label=compact(q.label).replace(/\s*\*$/,'')
 const opts=field.values||[],options=opts.map(o=>o.label)
 const checkbox=field.type==='multi_value_multi_select'&&/^question_\d+\[\]$/.test(name)
 const dropdown=field.type==='multi_value_single_select'&&/^question_\d+$/.test(name)
 if(!checkbox&&!dropdown||opts.some(o=>!/^\d+$/.test(String(o.value)))||new Set(opts.map(o=>String(o.value))).size!==opts.length)return null
 const yesNo=dropdown&&options.length===2&&options.includes('Yes')&&options.includes('No')
 const policy=Object.hasOwn(processingPolicies,board)&&processingPolicies[board]
 let answer,key='processing',link=''
 if(policy&&label===policy.label){
  if(checkbox!==!!policy.checkbox||options.length!==1||options[0]!==policy.choice||!linkOnly(q.description,policy.link,policy.title))return null
  answer=policy.choice;link=policy.link
 }else if(!compact(q.description)){
  if(narrow.has(label)){
   if(yesNo)answer='Yes'
   else if(options.length===1&&['I consent','I agree'].includes(options[0]))answer=options[0]
  }else if(yesNo&&((board==='sharkninjaoperatingllc'&&label===ads)||label==='Would you like to receive recruitment marketing emails?')){
   key='noMarketing';answer='No'
  }else if(yesNo&&((board==='cpisecurity'&&label===sms)||label==='Do you consent to receive text messages about your application?')){
   key='noTexts';answer='No'
  }
 }
 if(!answer)return null
 const saved=p.privacyOptions?.[key]===true
 const value=saved?answer:options.includes(extras[name])?extras[name]:''
 return {label,name,options,required:true,type:checkbox?'privacy':field.type,choice:checkbox?String(opts[0].value):'',source:saved?'profile':'answer',value,policy:key,policyLink:link}
}
