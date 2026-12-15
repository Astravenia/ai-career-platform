// Offline only. Install jsdom 26.1.0 in a disposable test prefix, see README.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {sendHosted} from '../src/hosted.mjs'
import {inspectPanel,confirmedPanel} from '../src/ashby-panel.mjs'
const {JSDOM}=createRequire(import.meta.url)('jsdom')
const url='https://jobs.ashbyhq.com/example/11111111-1111-4111-8111-111111111111/application'
const title='Data Analyst'
const bytes=Buffer.from('mock resume, not a real document')
const digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex')
const profile={name:'Test User',email:'test@example.org',resume:'resume.pdf',linkedin:'https://example.org/profile'}
const fields=Object.entries(profile).map(([name,value])=>({name,value}))
const plan={kind:'ashby',url,fields,ready:true}
const input=(id,type,name,attrs='required')=>'<label for="'+id+'">'+name+'</label><input id="'+id+'" name="'+id+'" type="'+type+'" '+attrs+'>'
const optional=input('ln','url','LinkedIn URL','')+'<label for="notes">Anything Else</label><textarea id="notes"></textarea>'
function fixture(extra=optional){
 const dom=new JSDOM('<h1>'+title+'</h1><a role="tab" id="job-application-form" aria-selected="true" aria-controls="form" href="'+url+'">Application</a>'+
 '<div role="tabpanel" id="form" aria-labelledby="job-application-form"><div>Autofill from resume<input type="file"><button>Upload file</button></div>'+
 input('_systemfield_name','text','Name')+input('_systemfield_email','email','Email')+
 '<label for="_systemfield_resume">Resume</label><input type="file" id="_systemfield_resume" accept=".pdf" required><button>Upload File</button>'+
 extra+'<button id="send">Submit Application</button></div>',{url})
 const w=dom.window,d=w.document
 Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}})
 w.HTMLElement.prototype.getClientRects=function(){return this.hidden?[]:[{}]}
 // Model the browser file API in memory, no disk or network I/O.
 class DataTransfer {files=[];items={add:f=>this.files.push(f)}}
 const file=d.getElementById('_systemfield_resume')
 Object.defineProperty(file,'files',{value:[],writable:true})
 Object.defineProperty(file,'validity',{get(){return {valid:file.files.length===1}}})
 const evaluate=(fn,arg)=>runInNewContext('('+fn.toString()+')(arg)',{arg,document:d,location:w.location,HTMLInputElement:w.HTMLInputElement,Event:w.Event,crypto,File,atob,DataTransfer})
 const inspect=(phase,values=profile)=>evaluate(inspectPanel,{phase,url,title,size:bytes.length,values,digest,data:phase==='attach'?bytes.toString('base64'):null})
 const clicks=[]
 d.getElementById('send').onclick=()=>{clicks.push(1);d.getElementById('form').remove();d.body.insertAdjacentHTML('beforeend','<h2>Thank you for applying!</h2>')}
 const page={goto:async link=>({ok:()=>link===url}),url:()=>url,evaluate,waitForSelector:async sel=>assert.ok(d.querySelector(sel)),waitForFunction:async fn=>assert.ok(await evaluate(fn))}
 return {d,file,inspect,clicks,page}
}
test('dynamic panel uses the actual resume control, leaves autofill and optional answers empty, commits once',async()=>{
 const {d,clicks,page}=fixture()
 assert.equal(d.querySelector('form input[type=file]'),null)
 let commits=0
 const result=await sendHosted(page,plan,title,bytes,async()=>true,async()=>{
  commits++
  assert.equal(d.querySelector('input[type=file]').files.length,0)
  assert.equal(d.querySelector('#ln').value,'')
  assert.equal(d.querySelector('#notes').value,'')
  assert.equal(d.querySelector('#_systemfield_email').value,profile.email)
  assert.equal(clicks.length,0)
  return true
 },()=>true)
 assert.equal(commits,1);assert.equal(clicks.length,1);assert.equal(result,'submitted')
})
test('exact required profile URL only, no inference from a missing value',async()=>{
 const fx=fixture(input('ln','url','LinkedIn'))
 assert.equal(await fx.inspect('fill',{...profile,linkedin:''}),'ashbyProfile')
 assert.equal(await fx.inspect('fill'),'typed')
 assert.equal(fx.d.querySelector('#ln').value,profile.linkedin)
})
test('additional controls, attestations and challenges halt before any upload or click',async()=>{
 for(const extra of ['<button>Yes</button><button>No</button>',input('other','text','Referral details'),input('notice','checkbox','I agree'),'<div role="combobox"></div>','<label for="extra">Why this job?</label><textarea required id="extra"></textarea>','<p>Verification code</p>','<p>By submitting you agree to terms</p>','<button>Submit Application</button>','<iframe title="challenge"></iframe>',input('other','file','Cover Letter','')]){
  const {file,clicks,page}=fixture(extra)
  await assert.rejects(sendHosted(page,plan,title,bytes,async()=>true,async()=>true,()=>true),/declaration|layout|ashbyQuestion|verification/)
  assert.equal(file.files.length,0);assert.equal(clicks.length,0)
 }
})
test('a newly displayed question, paused permission, and wrong job stop before attachment',async()=>{
 const fx=fixture()
 assert.equal(await fx.inspect('fill'),'typed')
 fx.d.querySelector('#form').insertAdjacentHTML('beforeend',input('new','text','Other'))
 assert.equal(await fx.inspect('attach'),'ashbyQuestion')
 assert.equal(fx.file.files.length,0)
 const other=fixture()
 let checks=0
 await assert.rejects(sendHosted(other.page,plan,title,bytes,async()=>++checks===1,async()=>true,()=>true),/paused/)
 assert.equal(other.file.files.length,0)
 await assert.rejects(sendHosted(other.page,plan,'Different job',bytes,async()=>true,async()=>true,()=>true),/changed/)
})
test('same-size file replacement and unconfirmed success cannot count as submitted',async()=>{
 const fx=fixture()
 assert.equal(await fx.inspect('fill'),'typed')
 assert.equal(await fx.inspect('attach'),'attached')
 fx.file.files=[new File([new Uint8Array(bytes.length)],'resume.pdf')]
 assert.equal(await fx.inspect('send'),'unverified')
 assert.equal(fx.clicks.length,0)
 fx.d.body.insertAdjacentHTML('beforeend','<h2>Thank you for applying!</h2>')
 assert.equal(fx.page.evaluate(confirmedPanel),false)
 fx.d.body.innerHTML='<h2>Application submitted successfully? No.</h2>'
 assert.equal(fx.page.evaluate(confirmedPanel),false)
})
test('a change during the final reservation prevents the click',async()=>{
 const {page,d,clicks}=fixture()
 const commit=async()=>{d.getElementById('form').insertAdjacentHTML('beforeend','<p>I certify these answers</p>');return true}
 await assert.rejects(sendHosted(page,plan,title,bytes,async()=>true,commit,()=>true),/declaration/)
 assert.deepEqual(clicks,[])
})
test('the active tab and exact system field names must match',async()=>{
 const changed=fixture()
 changed.d.getElementById('job-application-form').href=url+'?another'
 assert.equal(await changed.inspect('fill'),'changed')
 const mislabeled=fixture()
 mislabeled.d.getElementById('_systemfield_email').name='referrer_email'
 assert.equal(await mislabeled.inspect('fill'),'ashbyQuestion')
 assert.equal(mislabeled.file.files.length,0)
})
