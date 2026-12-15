// Offline Chromium fixtures only. No external requests or real applicants.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {sendHosted} from '../src/hosted.mjs'
import {BeforeClick} from '../src/declarations.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const fields=Object.entries({name:'Test User',email:'test@example.org',resume:'resume.pdf'}).map(([name,value])=>({name,value}))
const controls=[
 '<label for="_systemfield_name">Name</label><input name="_systemfield_name" id="_systemfield_name" type="text" required>',
 '<label for="_systemfield_email">Email</label><input name="_systemfield_email" id="_systemfield_email" type="email" required>',
 '<label for="_systemfield_resume">Resume</label><input id="_systemfield_resume" type="file" accept=".pdf" required>',
 '<button id="submit" type="submit">Submit Application</button>'
].join('')
function html(kind,url){
 const header=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; form-action 'none'"><h1>Data Analyst</h1>`
 if(kind==='lever')return header+'<form id="form">'+controls+'</form>'
 return header+'<a role="tab" id="job-application-form" aria-selected="true" aria-controls="form" href="'+url+'">Application</a>'+
  '<div role="tabpanel" id="form" aria-labelledby="job-application-form">'+controls+'</div>'
}
test('Offline Chromium exercises the final click boundary',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined,args:['--host-resolver-rules=MAP * ~NOTFOUND']})
 t.after(()=>browser.close())
 const scenarios=[
  ['ashby','confirmation',null,1],
  ['ashby','declaration','declaration',0],
  ['ashby','file swap','unverified',0],
  ['ashby','lost response','unknown',1],
  ['lever','disabled','layout',0],
  ['lever','declaration','declaration',0],
  ['lever','confirmation',null,1]
 ]
 await Promise.all(scenarios.map(async([kind,mode,reason,clicks])=>{
  const context=await browser.newContext({offline:true,serviceWorkers:'block'})
  try{
   const url='https://'+(kind==='ashby'?'jobs.ashbyhq.com':'jobs.lever.co')+'/example/11111111-1111-4111-8111-111111111111/'+(kind==='ashby'?'application':'apply')
   const plan={kind,url,ready:true,fields}
   let requests=0,commits=0
   await context.route('**/*',route=>{
    const req=route.request()
    if(req.url()!==url||req.method()!=='GET'||++requests!==1)return route.abort()
    return route.fulfill({contentType:'text/html',body:html(kind,url)})
   })
   const page=await context.newPage()
   page.setDefaultTimeout(5000)
   const adapter={
    goto:(...args)=>page.goto(...args),url:()=>page.url(),
    waitForSelector:(...args)=>page.waitForSelector(...args),
    evaluate:(...args)=>page.evaluate(...args),
    waitForFunction:(fn,options)=>page.waitForFunction(fn,undefined,options)
   }
   const commit=async()=>{
    commits++
    await page.evaluate(mode=>{
     const file=document.querySelector('input[type=file]')
     window.clicks=0
     document.getElementById('submit').onclick=e=>{
      e.preventDefault()
      window.clicks++
      document.body.innerHTML='<h2>Thank you for applying!</h2>'
     }
     if(mode==='declaration')document.getElementById('form').insertAdjacentHTML('beforeend','<p>I certify these answers</p>')
     if(mode==='disabled')document.getElementById('submit').disabled=true
     if(mode==='file swap'){
      const dt=new DataTransfer()
      dt.items.add(new File([new Uint8Array(file.files[0].size)],'resume.pdf',{type:'application/pdf'}))
      file.files=dt.files
     }
    },mode)
    if(mode==='lost response')adapter.waitForFunction=async()=>{throw Error('declaration')}
    return true
   }
   const send=sendHosted(adapter,plan,'Data Analyst',Buffer.from('sample'),async()=>true,commit,()=>page.url()===url)
   const name=kind+' '+mode
   if(!reason)assert.equal(await send,'submitted',name)
   else if(reason==='unknown')await assert.rejects(send,e=>!(e instanceof BeforeClick)&&e.message==='declaration',name)
   else await assert.rejects(send,e=>e instanceof BeforeClick&&e.message===reason,name)
   assert.deepEqual([requests,commits,await page.evaluate(()=>window.clicks)],[1,1,clicks],name)
   t.diagnostic(name+' · clicks '+clicks)
  }finally{await context.close()}
 }))
})
