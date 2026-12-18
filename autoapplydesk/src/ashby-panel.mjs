import {BeforeClick,checkPage} from './declarations.mjs'

// These functions run in the browser. Accept only the active application
// panel for this exact job. No fallback to positional or unlabeled controls.
export async function inspectPanel({phase,url,title,values,data,size,digest}){
 const norm=x=>String(x||'').replace(/\s+/g,' ').trim().toLowerCase()
 const all=(root,sel)=>[...root.querySelectorAll(sel)]
 const one=(root,sel)=>{const matches=all(root,sel);return matches.length===1?matches[0]:null}
 const visible=e=>e&&e.getClientRects().length&&!e.closest('[hidden],[inert],[aria-hidden=true]')
 const tab=one(document,'[role=tab]#job-application-form[aria-selected=true][aria-controls=form]')
 const panel=one(document,'[role=tabpanel]#form[aria-labelledby=job-application-form]')
 const heading=one(document,'h1')
 if(location.href!==url||location.origin!=='https://jobs.ashbyhq.com'||!visible(tab)||tab.href!==url||!visible(panel)||!visible(heading)||norm(heading.innerText)!==norm(title)||panel.querySelector('form'))return 'changed'
 const text=norm(document.body.innerText)
 if(/verify (your|you)|captcha|verification code|confirm you are human|security code/.test(text)||document.querySelector('iframe[title*="challenge" i],iframe[title*="captcha" i]'))return 'verification'
 if(/by (?:clicking|submitting).{0,220}(?:agree|accept|consent|certify|acknowledge)|automated (?:tools|applications|submissions)|do not use ai|privacy notice|terms of (?:use|service)/i.test(norm(panel.innerText)))return 'declaration'
 if(panel.querySelector('[aria-invalid=true],[aria-busy=true],[role=alert]'))return 'unverified'
 if(panel.querySelector('select,[contenteditable=true],[role=combobox],[role=checkbox],[role=radio],[role=switch],[role=listbox],[role=button],fieldset,legend'))return 'ashbyQuestion'
 const buttons=all(panel,'button')
 const submits=buttons.filter(b=>norm(b.innerText)==='submit application')
 if(submits.length!==1||!visible(submits[0])||buttons.some(b=>b.form||b.hasAttribute('formaction')||b.hasAttribute('formtarget')))return 'layout'
 const submit=submits[0]
 if(buttons.some(b=>b!==submit&&norm(b.innerText)!=='upload file'))return 'ashbyQuestion'
 const inputs={},seen=new Set(),labels=new Set()
 let autofill=0
 for(const e of all(panel,'input,textarea')){
  if(e.form||e.disabled||e.readOnly||e.hasAttribute('form'))return 'layout'
  if(!e.id&&!e.name&&e.type==='file'&&!e.required&&!e.files.length&&e.getAttribute('aria-required')!=='true'&&!e.labels?.length&&/autofill from resume/i.test(e.parentElement.innerText)&&++autofill===1)continue
  const label=e.labels?.length===1&&e.labels[0]
  if(!label||!panel.contains(label)||!e.id||label.htmlFor!==e.id||seen.has(e.id))return 'ashbyQuestion'
  seen.add(e.id);labels.add(label)
  const name=norm(label.textContent).replace(/\s*\*$/,'')
  const required=e.required||e.getAttribute('aria-required')==='true'||label.textContent.includes('*')
  let key
  if(e.id==='_systemfield_name'&&e.name===e.id&&name==='name'&&e.type==='text')key='name'
  else if(e.id==='_systemfield_email'&&e.name===e.id&&name==='email'&&e.type==='email')key='email'
  else if(e.id==='_systemfield_resume'&&name==='resume'&&e.type==='file'&&!e.multiple&&/(?:^|,)\s*(?:application\/pdf|\.pdf)\s*(?:,|$)/i.test(e.accept))key='resume'
  else if(e.type==='url'&&/^(linkedin|github|portfolio)(?: profile)?(?: url)?$/.test(name))key=name.split(' ')[0]
  else if(e.type==='textarea'&&name==='anything else'&&!required&&!e.value)continue
  else return 'ashbyQuestion'
  if(!required){
   if(!['linkedin','github','portfolio'].includes(key)||e.value)return 'layout'
   continue
  }
  if(inputs[key]||!values[key]||!String(values[key]).trim())return 'ashbyProfile'
  if(key!=='resume'&&(!visible(e)||e.value&&e.value.trim()!==values[key]))return 'unverified'
  inputs[key]=e
 }
 if(!inputs.name||!inputs.email||!inputs.resume||all(panel,'label').some(l=>!labels.has(l))||all(panel,'[aria-required=true]').some(e=>!Object.values(inputs).includes(e)))return 'layout'
 const resume=inputs.resume
 const textInputs=Object.entries(inputs).filter(([k])=>k!=='resume')
 if(phase==='fill'){
  if(resume.files.length)return 'unverified'
  for(const [k,e] of textInputs){
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,values[k])
   for(const name of ['input','change','blur'])e.dispatchEvent(new Event(name,{bubbles:true}))
  }
  if(textInputs.some(([k,e])=>!e.isConnected||e.value.trim()!==values[k]||!e.validity.valid)||!resume.isConnected||location.href!==url)return 'unverified'
  // A conditional question may appear after typing. Inspect again before attaching.
  return 'typed'
 }
 if(textInputs.some(([k,e])=>e.value.trim()!==values[k]||!e.validity.valid))return 'unverified'
 if(phase==='attach'){
  if(resume.files.length||!data)return 'unverified'
  const dt=new DataTransfer()
  dt.items.add(new File([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],'resume.pdf',{type:'application/pdf'}))
  resume.files=dt.files
  resume.dispatchEvent(new Event('change',{bubbles:true}))
  return 'attached'
 }
 const file=resume.files[0]
 if(!['verify','send'].includes(phase)||resume.files.length!==1||file?.size!==size||file.name!=='resume.pdf'||!resume.validity.valid||submit.disabled||submit.getAttribute('aria-disabled')==='true')return 'unverified'
 const layout=panel.innerHTML
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('')
 if(actual!==digest||!resume.isConnected||!submit.isConnected||!visible(submit)||submit.disabled||submit.getAttribute('aria-disabled')==='true'||resume.files[0]!==file||location.href!==url)return 'unverified'
 if(textInputs.some(([k,e])=>!e.isConnected||e.value.trim()!==values[k]||!e.validity.valid))return 'unverified'
 if(panel.innerHTML!==layout||norm(document.body.innerText)!==text||panel.querySelector('[aria-invalid=true],[aria-busy=true],[role=alert]'))return 'unverified'
 if(phase==='send')submit.click()
 return 'ok'
}

export function confirmedPanel(){
 if(document.querySelector('input[type=file],#form button,[role=alert]'))return false
 return [...document.querySelectorAll('h1,h2,h3,[role=status]')].some(el=>el.getClientRects().length&&/^(?:thank you for applying|thanks for applying|application submitted successfully|your application (?:was|has been) (?:successfully )?(?:submitted|received)|thank you for your application)[!.]?$/i.test(el.innerText.trim()))
}

export async function sendPanel(page,plan,title,bytes,guard,commit,safe){
 if(plan.kind!=='ashby'||!plan.ready||plan.manual?.length||!/^https:\/\/jobs\.ashbyhq\.com\/[\w-]+\/[\da-f-]{36}\/application$/i.test(plan.url)||!bytes.byteLength)throw Error('changed')
 const values=Object.fromEntries(plan.fields.filter(f=>['name','email','resume','linkedin','github','portfolio'].includes(f.name)).map(f=>[f.name,f.value]))
 const digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex')
 let verifiedText
 const inspect=async(phase,want)=>{
  if(!safe()||(phase!=='send'&&!await guard()))throw Error('paused')
  const text=await checkPage(page,[],true,phase==='send')
  if(phase==='verify')verifiedText=text
  if(phase==='send'&&text!==verifiedText)throw new BeforeClick('changed')
  if(!safe())throw Error('paused')
  const result=await page.evaluate(inspectPanel,{phase,url:plan.url,title,values,size:bytes.byteLength,digest,data:phase==='attach'?Buffer.from(bytes).toString('base64'):null})
  // These are explicit returns from inspectPanel before submit.click().
  if(phase==='send'&&['changed','verification','declaration','unverified','ashbyQuestion','layout','ashbyProfile'].includes(result))throw new BeforeClick(result)
  if(result!==want)throw Error(result||'layout')
 }
 await inspect('fill','typed')
 await inspect('attach','attached')
 await new Promise(resolve=>setTimeout(resolve,2400))
 await inspect('verify','ok')
 if(!safe()||!await commit()||!safe())throw Error('paused')
 await inspect('send','ok')
 await page.waitForFunction(confirmedPanel,{timeout:10500})
 if(new URL(page.url()).origin!=='https://jobs.ashbyhq.com')throw Error('unknown')
 return 'submitted'
}
