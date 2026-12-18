import {test} from 'node:test'
import assert from 'node:assert/strict'
import {privacyField,validExplanation} from '../src/privacy-options.mjs'
import {processingPolicies,preferences} from '../public/privacy-options.mjs'
const consent='Do you consent to the processing of your personal data solely for the purpose of evaluating this application?'
const binary=(label,description='')=>({label,description,required:true,fields:[{type:'multi_value_single_select',name:'question_1',values:[{value:1,label:'Yes'},{value:0,label:'No'}]}]})
const profile={privacyOptions:preferences({processing:true})}
test('A processing choice cannot act as a read declaration, marketing opt-in, or consent for other uses',()=>{
 assert.equal(privacyField('x',binary(consent),{}).value,'')
 assert.equal(privacyField('x',binary(consent),profile).value,'Yes')
 assert.equal(privacyField('x',binary(consent),{privacyOptions:preferences({processing:'true'})}).value,'')
 for(const more of ['I have read this notice.','I certify that my application is complete.','Allow future roles.','Share for 24 months.']){
  assert.equal(privacyField('x',binary(consent,more),profile),null)
  assert.equal(privacyField('x',binary(consent+' '+more),profile),null)
 }
 assert.equal(privacyField('x',{...binary(consent),required:false},profile),null)
 for(const [label,key] of [['Would you like to receive recruitment marketing emails?','noMarketing'],['Do you consent to receive text messages about your application?','noTexts']]){
  assert.equal(privacyField('x',binary(label),profile).value,'')
  assert.equal(privacyField('x',binary(label),{privacyOptions:{[key]:true}}).value,'No')
 }
})
test('Processing policies require the exact employer, link, description, type and response',()=>{
 for(const [board,policy] of Object.entries(processingPolicies)){
  const field={type:policy.checkbox?'multi_value_multi_select':'multi_value_single_select',name:'question_13'+(policy.checkbox?'[]':''),values:[{label:policy.choice,value:831}]}
  const q={label:policy.label,description:'<p><a href="'+policy.link+'" target="_blank" rel="noopener">'+policy.title+'</a></p>',required:true,fields:[field]}
  assert.equal(privacyField(board,q,profile).value,policy.choice)
  assert.equal(privacyField(board,q,{}).value,'')
  assert.equal(privacyField('other',q,profile),null)
  assert.equal(privacyField(board,{...q,description:q.description+' I agree'},profile),null)
  assert.equal(privacyField(board,{...q,description:q.description.replace(policy.link,'https://example.org')},profile),null)
  assert.equal(privacyField(board,{...q,fields:[field,field]},profile),null)
 }
 assert.equal(validExplanation('cloudflare',{description:'I consent to other uses'}),false)
})

import {hasDeclaration,checkPage} from '../src/declarations.mjs'
import {answerFor,savedAnswers} from '../public/answers.mjs'
test('Block declarations in escaped posting prose and rendered pages outside approved fields',async()=>{
 const label='By clicking Submit Application, you acknowledge that you have read the Privacy Statement.'
 assert.ok(hasDeclaration('&lt;em&gt;I acknowledge that prior to submitting this application, I have read and accepted the Privacy Notice for California Residents&lt;/em&gt;'))
 assert.ok(hasDeclaration('By submitting\nthis form you consent to reuse.'))
 assert.equal(hasDeclaration('See our privacy policy for more details.'),false)
 assert.equal(hasDeclaration(label,[label]),false)
 assert.ok(hasDeclaration(label+' '+label,[label]))
 await assert.rejects(checkPage({evaluate:async()=>label},[]),/declaration/)
 await checkPage({evaluate:async()=>label},[{value:'Acknowledge',notice:'example',label}])
})
test('An explicit employer history covers simple named employment questions only',()=>{
 const q='Have you ever worked at MongoDB before?'
 const ask=(p,label=q)=>answerFor(label,savedAnswers(p),'mongodb')
 assert.equal(ask({}), '')
 assert.equal(ask({neverEmployed:'MongoDB'}),'No')
 assert.equal(ask({employers:'Other Inc\nMongoDB, Inc.'}),'Yes')
 assert.equal(ask({employers:'MongoDB Labs',fullHistory:true}),'')
 assert.equal(ask({employers:'MongoDB',neverEmployed:'MongoDB'}),'')
 assert.equal(ask({employers:'Other',fullHistory:true}),'No')
 assert.equal(ask({fullHistory:true},'Have you ever worked at MongoDB or its affiliates?'),undefined)
 assert.equal(ask({fullHistory:true},'Have you ever applied to MongoDB?'),undefined)
 assert.equal(ask({fullHistory:true},'Have you ever worked for Microsoft?'),undefined)
})
