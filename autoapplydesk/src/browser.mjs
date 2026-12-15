import {reserve,meter} from './meter.mjs'
import {checkPage} from './declarations.mjs'
import {sendHosted} from './hosted.mjs'
import {refresh,one,exec} from './queue.mjs'
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function browserRun(env,fn,uid){
 const {default:puppeteer}=await import('@cloudflare/puppeteer')
 await reserve(env,Date.now())
 const browser=await puppeteer.launch(env.BROWSER,{recording:false})
 const start=Date.now()
 let timeout
 try{
  const page=await browser.newPage()
  page.setDefaultTimeout(5500)
  return await Promise.race([fn(page),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('timeout')),32000)})])
 }finally{clearTimeout(timeout);await browser.close().catch(()=>{});await meter(env.DB,uid||'diagnostics',start,Date.now()).catch(()=>console.warn('Meter unavailable'))}
}
async function guardedPage(page,url,title){
 const u=new URL(url)
 if(u.origin!=='https://job-boards.greenhouse.io'||!/^\/[a-zA-Z0-9_-]+\/jobs\/[0-9]+$/.test(u.pathname)||url!==u.origin+u.pathname)throw Error('changed')
 const r=await page.goto(url,{waitUntil:'domcontentloaded',timeout:12500})
 if(!r?.ok()||page.url()!==url)throw Error('changed')
 await page.waitForSelector('#application-form button[type=submit]')
 await delay(950)
 const good=await page.evaluate((title)=>{
  const clean=s=>s.replace(/\s+/g,' ').trim().toLowerCase()
  const form=document.querySelector('form#application-form')
  return document.querySelectorAll('form#application-form').length===1&&
   [...document.querySelectorAll('h1')].some(h=>clean(h.innerText)===clean(title))&&new URL(form.action).origin===location.origin&&new URL(form.action).pathname===location.pathname
 },title)
 if(!good)throw Error('changed')
}
async function fillForm(page,fields,bytes,guard,safe){
 const check=async()=>{
  if(!safe()||!await guard())throw Error('paused')
  await checkPage(page,fields)
  if(await page.evaluate(()=>/\b(verify (you are|your identity|your email)|security code|enter .{0,15}verification code|complete the captcha|confirm you are human)\b/i.test(document.body.innerText)||[...document.querySelectorAll('iframe[title*="challenge" i]')].some(f=>f.getBoundingClientRect().height>100)))throw Error('verification')
 }
 await check()
 const selector=n=>'#application-form #'+(n==='location'?'candidate-location':n)
 await page.evaluate(fields=>{
  const form=document.querySelector('#application-form')
  if(!form||form.querySelectorAll('button[type="submit"]').length!==1||!/^submit application$/i.test(form.querySelector('button[type="submit"]').innerText.trim()))throw Error('layout')
  const ids=fields.map(f=>f.name==='location'?'candidate-location':f.name)
  for(const el of form.querySelectorAll('input,textarea,select')){
   if(el.type==='checkbox'&&ids.includes(el.name))continue
   if(el.id&&el.id!=='country'&&(el.required||el.getAttribute('aria-required')==='true')&&!ids.includes(el.id))throw Error('required')
  }
  for(const field of fields){
   const id=field.name==='location'?'candidate-location':field.name
   const el=document.getElementById(id)
   if(!el||!form.contains(el)||el.disabled)throw Error('layout')
   if(field.type==='privacy'){
    if(el.tagName!=='FIELDSET'||el.querySelector('legend')?.textContent.replace(/[\s*]+/g,'')!==field.label.replace(/[\s*]+/g,'')||el.querySelectorAll('input[type=checkbox]').length!==1||el.querySelector('input[type=checkbox]')?.value!==field.choice||field.options?.length!==1||field.value!==field.options[0]||!['Acknowledge/Confirm','Acknowledge','I consent','I agree'].includes(field.value))throw Error('layout')
    continue
   }
   if(field.name==='resume'){if(el.type!=='file')throw Error('layout');continue}
   const label=el.labels?.[0]?.textContent||el.getAttribute('aria-label')||''
   const norm=s=>s.replace(/[\s*]+/g,'').toLowerCase()
   if(field.name!=='location'&&norm(label)!==norm(field.label))throw Error('layout')
  }
 },fields)
 const pick=async(sel,v,isUS=false)=>{
  await page.click(sel)
  if(isUS||sel.includes('candidate-location'))await page.keyboard.type(v)
  await page.waitForSelector('[role=option]',{visible:true,timeout:3500})
  const did=await page.evaluate(({v,isUS})=>{
   const opts=[...document.querySelectorAll('[role=option]')].filter(e=>e.getBoundingClientRect().width)
   const matches=opts.filter(o=>isUS?/^United States(?: of America)?\s*(?:\(\+1\)|\+1)?$/i.test(o.innerText.trim()):o.innerText.trim().toLowerCase()===v.toLowerCase())
   if(matches.length!==1)return false
   matches[0].click();return true
  },{v,isUS})
  if(!did)throw Error('selection')
 }
 if(fields.some(f=>f.name==='phone')&&await page.$(selector('country')))await pick(selector('country'),'United States',true)
 for(const f of fields){
  if(f.name==='resume')continue
  if(!safe())throw Error('changed')
  if(f.type==='privacy'){
   const sel='#application-form input[type=checkbox][value="'+f.choice+'"]'
   if(!await page.evaluate(({sel,name})=>{
    const boxes=document.querySelectorAll(sel)
    return boxes.length===1&&document.getElementById(name)?.contains(boxes[0])
   },{sel,name:f.name}))throw Error('layout')
   if(!await page.$eval(sel,e=>e.checked))await page.click(sel)
   continue
  }
  const sel=selector(f.name)
  if(f.options?.length||f.type==='location'){await pick(sel,f.value);continue}
  await page.focus(sel)
  await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control')
  await page.keyboard.sendCharacter(f.value)
  await page.keyboard.press('Tab')
 }
 await check()
 const b64=Buffer.from(bytes).toString('base64')
 await page.evaluate(data=>{
  const input=document.querySelector('#application-form #resume')
  const dt=new DataTransfer()
  dt.items.add(new File([Uint8Array.from(atob(data),s=>s.charCodeAt(0))],'resume.pdf',{type:'application/pdf'}))
  input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))
 },b64)
 await delay(1600);await check()
 const valid=await page.evaluate(({fields,size})=>{
  const form=document.querySelector('#application-form')
  if(!form||!form.checkValidity()||form.querySelector('[aria-invalid="true"]')||form.querySelector('button[type=submit]:disabled,button[type=submit][aria-disabled=true]'))return false
  return fields.every(f=>{
   const el=document.getElementById(f.name==='location'?'candidate-location':f.name)
   if(f.type==='privacy')return el?.querySelector('input')?.checked===true
   if(f.name==='resume')return el?.files?.[0]?.size===size||/resume\.pdf/i.test(form.innerText)
   if(!el)return false
   if(f.options?.length||f.type==='location')return el.closest('[class*="select__control"]')?.innerText.trim().toLowerCase()===f.value.toLowerCase()
   if(f.name==='phone')return el.value.replace(/\D/g,'').slice(-10)===f.value.replace(/\D/g,'').slice(-10)
   return el.value.trim()===f.value
  })
 },{fields,size:bytes.byteLength})
 if(!valid)throw Error('unverified')
}
async function send(page,safe,commit,fields){
 await checkPage(page,fields)
 if(!safe()||!await commit()||!safe())throw Error('paused')
 await page.click('#application-form button[type=submit]')
 await page.waitForFunction(()=>!document.querySelector('#application-form')&&[...document.querySelectorAll('h1,h2,[role=status]')].some(el=>/^(thank you for applying|thanks for applying|application (submitted|received)|your application has been (submitted|received)|thank you for your application)/i.test(el.innerText.trim())),{timeout:9500})
}
export async function deliver(env,plan,title,bytes,guard,commit,uid){
 let active=true
 try{return await browserRun(env,async page=>{
  const safe=()=>active&&page.url()===plan.url
  if(['ashby','lever'].includes(plan.kind))return sendHosted(page,plan,title,bytes,guard,commit,safe)
  await guardedPage(page,plan.url,title)
  await fillForm(page,plan.fields.filter(f=>f.value),bytes,guard,safe)
  await send(page,safe,commit,plan.fields)
  if(new URL(page.url()).origin!==new URL(plan.url).origin)throw Error('unknown')
  return 'submitted'
 },uid)}finally{active=false}
}
// Only a signed-in operator with D1 access can create this maintenance record.
// The fixture has no external form action. Never use customer data in diagnostics.
export async function diagnostics(env){
 const db=env.DB
 const test=await db.prepare("UPDATE diagnostics SET kind='running',stamp=? WHERE id='formcheck' AND kind='requested' RETURNING id").bind(Date.now()).first()
 if(!test)return
 let stage='launch',out=[]
 try{
  await refresh(db,'cloudflare').catch(()=>{})
  await browserRun(env,async page=>{
   stage='fixture'
   const fields=['first_name','last_name','email','phone','resume'].map((name,i)=>({name,label:name,value:['Test','Example','tester@example.org','2065550112','resume.pdf'][i]}))
   await page.setContent('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; form-action \'none\'"><h1>Private test</h1><form id="application-form">'+fields.map(f=>'<label for="'+f.name+'">'+f.label+'</label><input required id="'+f.name+'" name="'+f.name+'" type="'+(f.name==='resume'?'file':'text')+'">').join('')+'<button type="submit">Submit application</button></form>')
   await page.evaluate(fields=>{
    document.querySelector('form').onsubmit=async e=>{
     e.preventDefault()
     const data=new FormData(e.target)
     if(fields.every(f=>f.name==='resume'||data.get(f.name)===f.value)&&await data.get('resume').text()==='%PDF-1.4\nTest only\n%%EOF')document.body.innerHTML='<h1>Application received</h1>'
    }
   },fields)
   const safe=()=>page.url()==='about:blank'
   stage='fill'
   await fillForm(page,fields,new TextEncoder().encode('%PDF-1.4\nTest only\n%%EOF'),safe,safe)
   stage='send'
   await send(page,safe,safe)
   out.push('fixture ok')
   stage='public form'
   const j=await one(db,"SELECT id,title FROM jobs WHERE company='Cloudflare' AND seen>? ORDER BY title LIMIT 1",Date.now()-86400000)
   if(j){
    await guardedPage(page,'https://job-boards.greenhouse.io/cloudflare/jobs/'+j.id.split(':')[1],j.title)
    out.push('read-only public form '+j.id+' '+await page.evaluate(()=>['first_name','last_name','phone','email','resume'].filter(k=>document.getElementById(k)).length))
   }
  })
 }catch(e){out.push(stage+': '+String(e.message).replace(/https?:\/\/\S+|[\w-]{26,}/g,'[redacted]').slice(0,130))}
 await exec(db,"UPDATE diagnostics SET kind='done',detail=? WHERE id='formcheck'",out.join(' / '))
}
