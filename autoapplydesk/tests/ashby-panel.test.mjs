import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sendHosted} from '../src/hosted.mjs'
import {sendPanel,inspectPanel} from '../src/ashby-panel.mjs'
const url='https://jobs.ashbyhq.com/mock/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/application'
const plan={url,kind:'ashby',ready:true,fields:[],manual:[]}
const bytes=new Uint8Array([1,2,3])
const yes=()=>true
const no=()=>false
function mock(){
 const calls=[]
 const page={
  goto:async()=>({ok:yes}),
  waitForSelector:async sel=>assert.ok(sel.includes('tabpanel')),
  evaluate:async(fn,arg)=>{
   if(typeof arg==='string')return true
   if(fn!==inspectPanel)return 'Data Analyst'
   calls.push(arg.phase)
   return {fill:'typed',attach:'attached',verify:'ok',send:'ok'}[arg.phase]
  }
 }
 return {page,calls}
}
test('wrong application host, unresolved plan and manual holds cannot start panel entry',async()=>{
 const {page,calls}=mock()
 for(const change of [{url:url+'?other'},{url:url.replace('ashbyhq.com','example.org')},{kind:'lever'},{ready:false},{manual:['Check employer declaration']}]){
  await assert.rejects(sendPanel(page,{...plan,...change},'Data Analyst',bytes,yes,yes,yes),/changed/)
 }
 assert.deepEqual(calls,[])
})
test('the dynamic route stops if permission expires between typing and attaching',async()=>{
 const {page,calls}=mock()
 await assert.rejects(sendHosted(page,plan,'Data Analyst',bytes,()=>!calls.length,yes,yes),/paused/)
 assert.deepEqual(calls,['fill'])
})
test('a declaration appearing after profile entry prevents attachment',async()=>{
 const {page,calls}=mock(),evaluate=page.evaluate
 page.evaluate=async(fn,arg)=>calls.length&&arg===undefined?'I agree to the notice':evaluate(fn,arg)
 await assert.rejects(sendHosted(page,plan,'Data Analyst',bytes,yes,yes,yes),/declaration/)
 assert.deepEqual(calls,['fill'])
})
test('declined reservation cannot click even after successful verification',async()=>{
 const {page,calls}=mock()
 await assert.rejects(sendHosted(page,plan,'Data Analyst',bytes,yes,no,yes),/paused/)
 assert.deepEqual(calls,['fill','attach','verify'])
})
