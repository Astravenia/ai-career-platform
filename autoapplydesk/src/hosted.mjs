import {sendPanel} from './ashby-panel.mjs'
import {provider,upstreamSlug,sources,validJobKey,compatibleCompanies} from '../public/catalog.mjs'
import {verifyLeverDate} from './lever-date.mjs'
import {normalizeFeed} from './feeds.mjs'
import {BeforeClick,hasDeclaration,checkPage} from './declarations.mjs'
import {duties} from '../public/duties.mjs'
import {rank,graduateTenure,dataTrack,trackTitle} from '../public/match.mjs'

const cleanPosting=s=>String(s||'').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/<[^>]*>/g,' ').replace(/&(?:amp;)?nbsp;|\s+/g,' ').trim()
// Mask only the tenure directly tied to an optional qualifier. Preserve offsets
// and the original posting for the independent legal and sponsorship checks.
function requiredTenure(text){
 return text.replace(/\b(?:[2-9]|[1-9]\d)\s*(?:\+|[-–]\s*\d+)?\s*(?:years?|yrs?)\b/gi,(span,i)=>{
  const before=text.slice(Math.max(0,i-96),i)
  const after=text.slice(i+span.length,i+span.length+128).split(/[;.!?]/,1)[0]
  const prefix=/\b(?:preferred qualifications|nice to have|bonus points(?: if you have)?|preferred experience|preferred|desirable|optional)\s*[:·\-–—•*\s]*$/i.test(before)
  const suffix=/^\s*(?:of\s+[\w /-]{0,36}\s+)?(?:experience\s+)?(?:is\s+)?(?:preferred|optional|a plus|nice to have)\b(?!\s+(?:qualifications|skills|experience|requirements|education)\b)/i.test(after)
  if(!prefix&&!suffix)return span
  if(/\b(?:required|mandatory|minimum|must|at least|need)\s*[:\s]*$/i.test(before)||/\b(?:required|mandatory|must|minimum)\b/i.test(after.split(/\d/)[0]))return span
  return ' '.repeat(span.length)
 })
}
export function checks(p,content,title=""){
 const text=cleanPosting(content)
 const issues=[]
 const visaText=text.replace(/\b(?:without (?:the need for )?|no )sponsorship for (?:an? )?(?:US |U\.S\. )?export licen[cs]e\b/gi,' ')
 if(/\bactive\s+TS\/SCI\s+(?:security\s+)?clearance\s+(?:is\s+)?required\b/i.test(text))issues.push('The employer requires active TS/SCI clearance.')
 if(p.sponsor==='yes'&&/(?:unable to|cannot|can[’\x27]t|do not|don[’\x27]t|does not|doesn[’\x27]t|will not|won[’\x27]t|not able to|no)\s+(?:provide |offer |support )?(?:employment |immigration |visa )?sponsor|without (?:the need for )?(?:visa )?sponsorship|sponsorship (?:is )?(?:unavailable|not (?:available|provided|offered))/i.test(visaText))issues.push('Check a sponsorship restriction on the employer site.')
 // A posting's lower bound controls eligibility. This never changes answers.
 const flexible=dataTrack(p)&&trackTitle(title)
 const tenure=requiredTenure(text).replace(/\b(?:0|1|2)\s*(?:\+|(?:-|–|—|to|&(?:amp;)?(?:ndash|#8211);)\s*\d+)?\s*(?:years?|yrs?)\b/gi,s=>flexible?' '.repeat(s.length):s)
 const years=p.level==='graduate'&&tenure.replace(/\b[01]\s*(?:-|–|—|to|&(?:amp;)?(?:ndash|#8211);)\s*\d+(?=\s*(?:years?|yrs?)\b)/gi,'entry range').match(/\b((?:[2-9]|[1-9]\d)\s*(?:\+|[-–] ?\d+)?)\s*(?:yrs?|years?)\b.{0,45}\b(?:experience|working|building|using|developing|professional)\b/i)
 if(/\bITAR requirements\b|\bsubject to (?:the )?ITAR\b/i.test(text))issues.push('Check ITAR export license requirements for this role.')
 const domainYears=!years&&p.level==='graduate'&&tenure.match(/\b([2-9]|[1-9]\d)(?:\+|\s*[-–]\s*\d+)?\s*years?\s+(?:in|of)\s+(?:an? )?(?:analytics|product analytics|data science|business intelligence|data analytics|process improvement|operations|machine learning|analytical role|similar role)\b/i)
 if(domainYears)issues.push('The posting mentions '+domainYears[1]+' or more years of experience in this field. Check the requirements.')
 if(years)issues.push('The posting mentions '+years[1].trim()+' years of experience'+(/\bor (?:an? )?Ph\.?D\b/i.test(text.slice(years.index,years.index+185))?' or a PhD':'')+'. Check the requirements.')
 if(visaText!==text)issues.push('Check the export license condition separately from work visa sponsorship.')
 return issues
}
export function constraints(p,content,title=''){
 const text=cleanPosting(content)
 const issues=checks(p,content,title)
 if(p.level==='graduate'&&graduateTenure(title,dataTrack(p)&&trackTitle(title)?3:2))issues.push('The title specifies prior experience. Check the minimum before applying.')
 if(hasDeclaration(content))issues.push('Review a declaration in the posting on the employer site.')
 if(p.work!=='yes'||!['yes','no'].includes(p.sponsor))issues.push('Verify work authorization and sponsorship in Settings.')
 if(/(?:no|prohibit(?:s|ed)?|do not (?:use|permit)) (?:the use of )?(?:automated (?:tools|applications|submissions)|bots|ai (?:tools|assistance))|(?:automation|automated applications|ai tools) (?:are |is )?(?:not allowed|prohibited)|(?:active|security) clearance|(?:US|U\.S\.) citizenship required/i.test(text))issues.push('Check the employer’s restrictions directly.')
 return issues
}
export async function hostedPlan(job,p,request=fetch){
 const [board,id]=job.job.split(':'),kind=provider(board),slug=upstreamSlug(board)
 if(!['ashby','lever'].includes(kind)||!validJobKey(job.job)||job.company!==sources[board]||!compatibleCompanies.includes(job.company))throw Error('changed')
 const ash=kind==='ashby'
 const api=ash?'https://api.ashbyhq.com/posting-api/job-board/'+slug:'https://api.lever.co/v0/postings/'+slug+'/'+id+'?mode=json'
 const res=await request(api,{redirect:'manual',signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error(res.status===404?'closed':'feed')
 const data=await res.json(),raw=ash?data.jobs?.find(r=>r.id===id):data
 if(!raw||raw.id!==id)throw Error('closed')
 const [doc]=normalizeFeed(board,[raw])
 const original=ash?raw.jobUrl:raw.hostedUrl,apply=raw.applyUrl
 if(!doc||!original||original!==job.url||doc.publicUrl!==original||apply!==original+(ash?'/application':'/apply')||doc.title.trim()!==job.title.trim()||doc.location.name.slice(0,200)!==job.location)throw Error('changed')
 const proof={undated:ash&&raw.publishedAt==null&&raw.isListed===true}
 if(!ash&&!doc.first_published)doc.first_published=await verifyLeverDate(board,raw,request,Date.now(),proof)
 const description=ash?raw.descriptionPlain:[raw.descriptionPlain,...(raw.lists||[]).map(x=>x.content),raw.additionalPlain].join(' ')
 if(!rank({...job,evidence:duties(job.title,description)},p,[]))throw Error('changed')
 const manual=constraints(p,description,job.title)
 if(!description?.trim())manual.push('Check the full description on the employer site.')
 const fields=[['name','Name',[p.first,p.last].filter(Boolean).join(' ')],['email','Email',p.email],['phone','Phone',p.phone],['resume','Resume','resume.pdf']].map(([name,label,value])=>({name,label,value,source:'profile',required:true}))
 for(const [key,name,label] of [['first','first','First name'],['last','last','Last name'],['linkedin','linkedin','LinkedIn URL'],['github','github','GitHub URL'],['portfolio','portfolio','Portfolio URL'],['employer','employer','Most recent employer'],['home','home','Current location']]){
  if(p[key])fields.push({name,label,value:p[key],source:'profile',required:false})
 }
 for(const [name,label] of [['portfolio','Portfolio URL'],['schoolName','University name'],['studyField','Field of study'],['jobTitle','Most recent job title'],['availability','Availability to start']]){
  if(p[name]&&!fields.some(x=>x.name===name))fields.push({name,label,value:p[name],source:'profile',required:false})
 }
 return {kind,board,url:apply,fields,manual,ready:!manual.length&&fields.every(f=>f.value)&&!!p.first&&!!p.last,source:{first_published:doc.first_published,undated:proof.undated===true&&raw.publishedAt==null},description}
}

// Restrict automatic hosted forms to unequivocal profile fields. Never act on a
// challenge, consent, screening choice or legal question.
export async function sendHosted(page,plan,title,bytes,guard,commit,safe){
 const res=await page.goto(plan.url,{waitUntil:'domcontentloaded',timeout:12500})
 if(!res?.ok()||!safe())throw Error('changed')
 const panel='[role=tabpanel]#form[aria-labelledby=job-application-form] input[type=file]#_systemfield_resume'
 await page.waitForSelector(plan.kind==='ashby'?'form input[type=file],'+panel:'form input[type=file]',{timeout:7000})
 if(plan.kind==='ashby'&&await page.evaluate(sel=>!!document.querySelector(sel)&&!document.querySelector(sel).form,panel))return sendPanel(page,plan,title,bytes,guard,commit,safe)
 const values=Object.fromEntries(plan.fields.map(f=>[f.name,f.value]))
 const inspect=async phase=>{
  if(!safe()||(phase!=='send'&&!await guard()))throw Error('paused')
  await checkPage(page,[],false,phase==='send')
  const ok=await page.evaluate(({title,values,phase,size,data})=>{
   const norm=s=>String(s||'').toLowerCase().replace(/[\s*]+/g,' ').trim()
   if(![...document.querySelectorAll('h1,h2')].some(e=>norm(e.innerText)===norm(title)))return false
   const text=document.body.innerText
   if(/verify (your|you)|captcha|verification code|by (?:clicking|submitting).{0,180}(?:agree|consent|certify|acknowledge)|automated (?:tools|applications|submissions)|do not use ai/i.test(text)||document.querySelector('iframe[title*="challenge" i], [aria-invalid=true]'))return false
   const buttons=[...document.querySelectorAll('button,input[type=submit]')].filter(el=>el.form&&/^(submit application|submit my application)$/i.test(norm(el.innerText||el.value))&&el.getClientRects().length)
   if(buttons.length!==1)return false
   const button=buttons[0],form=button.form
   if(new URL(form.action).origin!==location.origin||form.target&&form.target!=='_self'||button.hasAttribute('formaction'))return false
   const inputs={}
   for(const e of form.elements){
    if(['submit','button','hidden','reset','fieldset'].includes(e.type)||e.tagName==='BUTTON')continue
    const label=norm(e.labels?.[0]?.textContent||e.getAttribute('aria-label')||e.closest('label')?.innerText||e.parentElement?.previousElementSibling?.innerText)
    const optional={'first name':'first','last name':'last','linkedin':'linkedin','linkedin profile':'linkedin','linkedin url':'linkedin','linkedin profile url':'linkedin','github url':'github','github':'github','portfolio url':'portfolio','portfolio':'portfolio','current or most recent employer':'employer','current location':'home','github profile url':'github','github profile':'github','personal website':'portfolio','portfolio link':'portfolio','university name':'schoolName','college or university':'schoolName','field of study':'studyField','major':'studyField','current or most recent job title':'jobTitle','most recent job title':'jobTitle','when are you available to start work?':'availability'}
    const extra=Object.hasOwn(optional,label)?optional[label]:null
    const key=extra||(/^(full |your )?name$/.test(label)?'name':/^e-?mail( address)?$/.test(label)?'email':/^phone( number)?$/.test(label)?'phone':e.type==='file'&&(/^(attach )?(your )?resume(\s*\/\s*cv)?( upload file| attach resume\/cv)?$/.test(label)||e.name==='resume'||e.name==='_systemfield_resume')?'resume':null)
    if(extra&&!['first','last'].includes(extra)&&!e.required&&e.getAttribute('aria-required')!=='true'&&!/\*/.test(e.labels?.[0]?.textContent||''))continue
    if(extra&&!values[extra]){
     if(e.required||e.getAttribute('aria-required')==='true'||/\*/.test(e.labels?.[0]?.textContent||''))return false
     continue
    }
    if(!key){
     if(e.type==='file'&&!e.required&&(/autofill/i.test(e.parentElement?.innerText||e.parentElement?.parentElement?.innerText||'')||!label&&!e.name&&!e.id))continue
     if(e.required||e.getAttribute('aria-required')==='true'||/\*/.test(e.labels?.[0]?.textContent||'')||!label||['checkbox','radio','select-one','select-multiple','file'].includes(e.type))return false
     continue
    }
    if((key!=='resume'&&e.value&&e.value.trim()!==values[key])||inputs[key]||e.disabled||e.readOnly||!(key==='resume'?e.type==='file':['text','tel','email','url'].includes(e.type)))return false
    inputs[key]=e
   }
   if(!(inputs.name||inputs.first&&inputs.last)||!inputs.email||!inputs.resume)return false
   if([...form.querySelectorAll('[aria-required=true],label,legend')].some(l=>{
    if(l.getAttribute('aria-required')!=='true'&&!l.textContent.includes('*'))return false
    return !Object.values(inputs).some(e=>e===l||l.control===e||l.contains(e)||e.labels&&[...e.labels].includes(l))
   }))return false
   if(phase==='fill'){
    for(const [k,e] of Object.entries(inputs)){
     if(k==='resume')continue
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,values[k])
     for(const type of ['input','change','blur'])e.dispatchEvent(new Event(type,{bubbles:true}))
    }
    const dt=new DataTransfer()
    dt.items.add(new File([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],'resume.pdf',{type:'application/pdf'}))
    inputs.resume.files=dt.files
    inputs.resume.dispatchEvent(new Event('change',{bubbles:true}))
    return true
   }
   if(!form.checkValidity()||button.disabled||button.getAttribute('aria-disabled')==='true'||form.querySelector('[aria-busy=true]')||!Object.entries(inputs).every(([k,e])=>k==='resume'?e.files?.[0]?.size===size:e.value.trim()===values[k]))return false
   if(phase==='send')button.click()
   return true
  },{title,values,phase,size:bytes.byteLength,data:phase==='fill'?Buffer.from(bytes).toString('base64'):null})
  if(phase==='send'&&ok===false)throw new BeforeClick('layout')
  if(ok!==true)throw Error('layout')
 }
 await inspect('fill')
 await new Promise(r=>setTimeout(r,2400))
 await inspect('verify')
 if(!safe()||!await commit()||!safe())throw Error('paused')
 // The dispatch has moved to sending. Recheck the page before the only click.
 await inspect('send')
 await page.waitForFunction(()=>!document.querySelector('form input[type=file]')&&/your application was successfully submitted|thanks for applying|thank you for applying|application submitted successfully/i.test(document.body.innerText),{timeout:10500})
 if(new URL(page.url()).origin!==new URL(plan.url).origin)throw Error('unknown')
 return 'submitted'
}
