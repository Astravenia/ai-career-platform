import {test} from 'node:test'
import assert from 'node:assert/strict'
import {savedAnswers,sponsorAnswer,answerFor,kbra,noticeRules,immigration} from '../public/answers.mjs'
import {noticeVersion,recordNotices} from '../src/notices.mjs'
import {rank} from '../public/match.mjs'
import {makePlan} from '../src/forms.mjs'
import {constraints} from '../src/hosted.mjs'
const p={first:'Test',last:'Applicant',email:'candidate@example.org',phone:'2065550100',roles:['Data Analyst'],level:'graduate',home:'New York, New York, United States',city:'',locatedUS:'yes',work:'yes',sponsor:'yes',includeDataEntry:true}
const j={company:'KBRA',job:kbra+':12345',title:'ABS Surveillance Data Entry Analyst (NY)',location:'New York, New York'}
const q=(name,label,type='input_text',values=[])=>({label,required:true,fields:[{name,type,values:values.map((label,i)=>({label,value:i+1}))}]})
const doc={id:12345,title:j.title,location:{name:j.location},questions:[q('first_name','First Name'),q('last_name','Last Name'),q('email','Email'),q('phone','Phone'),q('resume','Resume/CV','input_file')],location_questions:[{required:true}]}
const choice='Acknowledge/Confirm'
const ack=q('question_89',noticeRules[kbra].prompt,'multi_value_single_select',[choice])
const version='a'.repeat(64)
const read={...p,notices:{[kbra]:{version}}}
test('Timing, amounts, US address and identity answers keep their distinct meanings',()=>{
 assert.equal(sponsorAnswer({sponsorNow:'no',sponsorFuture:'yes'}),'yes')
 assert.equal(sponsorAnswer({sponsorNow:'no',sponsorFuture:'no',sponsor:'yes'}),'no')
 assert.equal(answerFor('Do you '+immigration,p,kbra),'')
 assert.equal(answerFor('Are you willing to work in our New York office?',p,kbra),'')
 assert.equal(answerFor('Preferred First Name',p,kbra),'')
 assert.equal(answerFor('City',{...p,city:'Dallas'},kbra),'New York')
 assert.equal(answerFor('State',{...p,locatedUS:'no'},kbra),undefined)
 assert.throws(()=>savedAnswers({annualBase:'90000-80000'}))
 assert.throws(()=>savedAnswers({portfolio:'javascript:alert()'}))
 assert.equal(answerFor('What are your base salary expectations?',savedAnswers({annualBase:'$80,000–90,000'}),kbra),'$80,000–$90,000')
 assert.equal(answerFor('What are your total compensation expectations?',{annualBase:'90000'},kbra),'')
 assert.equal(answerFor('Salary history?',p,kbra),undefined)
})
test('Legacy grants stay narrow and entry-level ranges do not look like minimum experience',()=>{
 assert.ok(!rank(j,{...p,includeDataEntry:undefined}))
 assert.ok(rank(j,p))
 assert.ok(!rank({...j,title:'Senior Data Entry Analyst'},p))
 for(const years of ['0-2','0–2','0 to 2','0&ndash;2'])assert.deepEqual(constraints(p,years+' years of business experience'),[])
 assert.ok(constraints(p,'0-2 years possible, but 3+ years of relevant experience required').length)
})
test('KBRA requires eight additional answers and reuses only verified, scoped details',()=>{
 const yn=(n,l)=>q('question_'+n,l,'multi_value_single_select',['Yes','No'])
 const referral='Were you referred by a current KBRA employee? If yes, then please indicate the specific KBRA employee. If no, then please say N/A.'
 const conflict='Please disclose any outside business activities in which you participate that may present a possibility of conflict of interest to KBRA.'
 const d={...doc,questions:[...doc.questions,q('question_81','How soon are you available to start a new role?'),yn(82,'Are you legally authorized to work in the U.S.?'),yn(83,'Do you '+immigration),yn(84,'Will you in the future '+immigration),q('question_85','What are your base salary expectations and total compensation expectations? (Please specify and please provide a number or range)','textarea'),yn(86,'Are you willing to work in our New York office?'),q('question_87',referral),q('question_88',conflict,'textarea'),ack]}
 const full={...read,...savedAnswers({includeDataEntry:true,availability:'Two weeks after offer',sponsorNow:'no',sponsorFuture:'yes',annualBase:'80000-90000',annualTotal:'100000',nyOffice:'yes',kbraReferred:'no',kbraConflict:'no'})}
 assert.equal(makePlan(j,p,d).fields.filter(x=>!x.value).length,8)
 const ready=makePlan(j,full,d,{},version)
 assert.ok(ready.ready)
 assert.equal(ready.fields.length,15)
 assert.deepEqual(ready.fields.slice(7,9).map(x=>x.value),['No','Yes'])
 assert.deepEqual(ready.fields.slice(11,14).map(x=>x.value),['N/A','None',choice])
 assert.equal(answerFor(referral,full,'other'),undefined)
 assert.equal(answerFor(conflict,full,'other'),undefined)
 assert.equal(answerFor(conflict,{...full,kbraConflict:'yes'},kbra),'')
 for(const v of ['','b'.repeat(64)])assert.ok(!makePlan(j,full,d,{},v).ready)
 assert.ok(!makePlan(j,{...full,home:'San Diego, CA'},d,{},version).ready)
 assert.ok(!makePlan(j,full,{...d,questions:[...d.questions.slice(0,-1),{...ack,label:ack.label+' I consent.'}]},{},version).ready)
 assert.ok(makePlan(j,{...full,notices:{}},d,{question_89:choice}).ready)
})
test('Notice confirmation is explicit, tied to the applicant, and removable',async()=>{
 const verify=async()=>version
 const saved=await recordNotices(null,p,{['read_'+kbra]:version},verify)
 assert.equal(saved[kbra].version,version)
 assert.deepEqual(await recordNotices(read,p,{},verify),{})
 assert.deepEqual(await recordNotices(read,p,{['read_'+kbra]:'keep'},verify),read.notices)
 assert.deepEqual(await recordNotices(read,{...p,email:'second@example.org'},{['read_'+kbra]:'keep'},verify),{})
 assert.deepEqual(await recordNotices(null,p,{['read_'+kbra]:version},async()=>''),{})
})
test('Only approved public pages count and both visible changes and link changes expire confirmation',async()=>{
 const mock=(extra='',href='/policy')=>async()=>new Response('<main>Privacy Notice Privacy Policy Applicants '+('text '.repeat(2000))+extra+'<a href="'+href+'">link</a></main>',{headers:{'content-type':'text/html'}})
 const a=await noticeVersion(kbra,mock())
 assert.equal(a.length,64)
 assert.notEqual(a,await noticeVersion(kbra,mock('Updated')))
 assert.notEqual(a,await noticeVersion(kbra,mock('','/different')))
 assert.equal(await noticeVersion('https://example.org',mock()),'')
 assert.equal(await noticeVersion(kbra,async()=>new Response('unavailable')),'')
})
test('Cloudflare requires an exact supported checkbox, with no transfer of a KBRA confirmation',()=>{
 const job={...j,company:'Cloudflare',job:'cloudflare:12345'}
 const d={...doc,questions:[...doc.questions,q('question_123[]',noticeRules.cloudflare.prompt,'multi_value_multi_select',[choice])]}
 assert.ok(!makePlan(job,read,d,{},version).ready)
 assert.ok(makePlan(job,{...p,notices:{cloudflare:{version}}},d,{},version).ready)
 assert.ok(!makePlan(job,p,d,{'question_123[]':'yes'}).ready)
})
test('Export licensing is distinct from workplace sponsorship and neither is auto-approved',()=>{
 const p={work:'yes',sponsor:'yes',level:'graduate'}
 const exportRule='without sponsorship for an export license.'
 const only=constraints(p,exportRule)
 assert.equal(only.length,1)
 assert.match(only[0],/export license condition/)
 const both=constraints(p,exportRule+' No visa sponsorship.')
 assert.ok(both.some(v=>v.includes('sponsorship restriction')))
 assert.ok(both.some(v=>v.includes('export license condition')))
 assert.match(constraints(p,'An active TS/SCI clearance is required to start.')[0],/TS\/SCI/)
 assert.match(constraints(p,'5+ years of industry experience or a PhD in statistics')[0],/5\+ years of experience or a PhD/)
})

test('optional tenure alone is not a hard minimum for graduate analysts',()=>{
 const p={work:'yes',sponsor:'yes',level:'graduate'}
 for(const text of ['Preferred qualifications 2+ years of process improvement, operations, or analyst experience','<b>Nice to have:</b> 3 years of experience using SQL.','2 years of analytics experience preferred','2+ yrs experience is a plus']){
  assert.deepEqual(constraints(p,text),[],text)
 }
})
test('optional tenure cannot hide a required minimum or sponsor restriction',()=>{
 const p={work:'yes',sponsor:'yes',level:'graduate'}
 for(const text of ['Preferred qualifications 2 years of experience. Must have 3 years of analytics experience','2 years of experience required, 5 years of experience preferred','2–5 years of experience in business analytics','Preferred: 3 years of experience required','3 years of experience. Preferred qualifications: Excel','3 years of experience Preferred qualifications: Excel']){
  assert.ok(constraints(p,text).some(x=>x.includes('years of experience')),text)
 }
 assert.ok(constraints(p,'Preferred: 3 years of experience. We do not sponsor visas.').some(x=>x.includes('sponsorship')))
})
test('distinguish required declarations and multiple choice without selecting personal answers',()=>{
 const qs=[...doc.questions,q('question_15[]','Why are you interested?','multi_value_multi_select',['Culture','Other'])]
 const a=makePlan(j,p,{...doc,questions:qs},{'question_15[]':'Culture'})
 assert.equal(a.ready,false)
 assert.match(a.manual[0],/options.*Why are you interested/)
 assert.ok(!a.fields.some(x=>x.name==='question_15[]'))
 const b=makePlan(j,p,{...doc,data_compliance:[{requires_retention_consent:true}],compliance:[{questions:[{required:true}]}]})
 assert.equal(b.ready,false)
 assert.match(b.manual.join(' '),/data consent.*compliance questions/)
})
