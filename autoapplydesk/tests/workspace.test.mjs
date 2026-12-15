import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardJobs,shortlist,rank} from '../public/match.mjs';
import {readFileSync} from 'node:fs';
const p={name:'Test Example',email:'tester@example.org',roles:['Data Analyst','Software Engineer','Data Scientist'],remote:'any',work:'yes',sponsor:'yes',level:'graduate',daily:3,test:true,city:''};
const j={title:'Data Analyst',location:'Seattle, WA'};
test('Matching respects location, level, skills and remote preferences',()=>{
 assert.equal(rank(j,p,['SQL']).score,78);
 assert.equal(rank({...j,location:'Toronto, Canada'},p),null);
 assert.equal(rank({...j,title:'Senior Data Analyst'},p),null);
 assert.equal(rank(j,{...p,remote:'only'}),null);
 assert.equal(rank(j,{...p,city:'Miami'}),null);
 assert.equal(shortlist([{...j,title:'Manager'},j],p).length,1)
});
test('Job links are fixed to the approved provider',()=>{
 assert.equal(boardJobs('stripe',[{id:999,title:j.title,location:{name:j.location},absolute_url:'https://example.org'}])[0].url,'https://stripe.com/jobs/search?gh_jid=999')
});
const run=process.env.DESK_LOCAL==='1';
const host='http://127.0.0.1:8792';
const client=()=>{let cookie='';return async (route,body,code=200,origin=host)=>{
 const r=await fetch(host+'/api/'+route,{method:body?'POST':'GET',headers:{cookie,Origin:origin,'X-Desk':'1','X-Name':'Sample.pdf','X-Skills':'SQL|Python'},body:body?typeof body==='string'?body:JSON.stringify(body):undefined});
 assert.equal(r.status,code,route+' HTTP '+r.status+' expected '+code);
 if(route==='login'&&r.ok)cookie=r.headers.get('set-cookie').split(';')[0];
 return r.headers.get('content-type')?.startsWith('application/pdf')?r.text():r.json()
}};
test('Worker + D1: isolation, background run, stable PDF, replay, sign-out',{skip:!run},async()=>{
 const a=client(),b=client();
 const key=f=>readFileSync(process.env.DESK_FIXTURES+'/local-'+f,'utf8').trim();
 const publicCounts=await a('coverage')
 for(const field of ['employers','weekEmployers','dayEmployers','dated','day','week'])assert.equal(publicCounts[field],1)
 assert.equal(publicCounts.smallBoardEmployers,0)
 assert.doesNotMatch(JSON.stringify(publicCounts),/stripe|987654|example.org|uid|login_hash/i)
 await a('desk',null,401);
 await a('login',{key:'invalid'},401);
 await a('login',{key:key('key')});await b('login',{key:key('second')});
 await a('profile',p,403,'https://example.org');
 await a('profile',{...p,work:''},400);
 await a('notice?board=unknown').then(r=>assert.equal(r.version,''))
 await a('profile',{...p,annualBase:'90000-80000'},400)
 await a('profile',{...p,sponsor:undefined,sponsorNow:'no',sponsorFuture:'yes',privacyOptions:{processing:true,noTexts:true,noMarketing:false},annualBase:'80,000–90,000',kbraReferred:'no',read_cloudflare:'keep',includeDataEntry:true})
 const saved=(await a('desk')).profile
 assert.equal(saved.sponsor,'yes');assert.equal(saved.sponsorNow,'no')
 assert.equal(saved.annualBase,'80000-90000');assert.equal(saved.includeDataEntry,true)
 assert.deepEqual(saved.privacyOptions,{processing:true,noTexts:true,noMarketing:false})
 assert.equal(saved.kbraReferred,'no');assert.deepEqual(saved.notices,{})
 assert.ok(!(await b('desk')).profile)
 await a('profile',p);
 assert.equal((await a('desk')).profile.annualBase,undefined)
 assert.equal((await a('desk')).profile.privacyOptions.processing,false)
 await b('confirm-notices',{accept:true,versions:{cloudflare:'x'}},409)
 await a('pdf','invalid',400);
 const pdf='%PDF-1.7\n% CONTROLLED TEST\n%%EOF';
 const x=await a('pdf',pdf);
 await b('pdf/'+x.id,null,404);
 await b('version',{id:x.id},404);
 let d=await a('desk');assert.ok(d.recs.length>0);
 await a('enable',{on:true,revision:d.revision});
 await a('logout',{});await a('desk',null,401);
 const trigger=()=>fetch(host+'/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*').then(r=>assert.equal(r.status,200));
 await trigger();
 await a('login',{key:key('key')});
 d=await a('desk');
 for(let i=0;i<40&&!d.log.length;i++){await new Promise(resolve=>setTimeout(resolve,300));d=await a('desk')}
 assert.equal(d.log[0].trigger,'scheduled');
 assert.equal(d.apps.filter(r=>r.channel==='sandbox').length,1);
 assert.ok(d.apps.some(r=>r.status==='review'));
 assert.equal((await b('desk')).apps.length,0);
 const live=d.apps.find(r=>r.channel==='greenhouse');
 await b('status',{id:live.id,status:'reported'},400);
 await trigger();assert.equal((await a('desk')).apps.length,d.apps.length);
 await a('pdf',pdf.replace('TEST','TEST V2'));
 d=await a('desk');assert.equal(d.enabled,false);
 assert.notEqual(d.current,x.id);assert.equal(d.apps[0].pdf,x.id);
 assert.equal(await a('pdf/'+x.id),pdf);
 await a('remove',{id:x.id},400);
 await a('status',{id:live.id,status:'reported'});
 assert.equal((await a('desk')).apps.find(r=>r.id===live.id).status,'reported');
 await a('delete',{confirm:'DELETE'});await a('desk',null,401);
 await b('delete',{confirm:'DELETE'})
})

test('Landing, app, and demo link use fixed trusted hosts',async()=>{
 const {default:worker}=await import('../src/worker.mjs');
 const env={ASSETS:{fetch:()=>new Response('asset')}};
 for(const [url,location,status] of [
  ['https://autoapplydesk.com/desk','https://app.autoapplydesk.com/desk',302],
  ['https://app.autoapplydesk.com/','https://app.autoapplydesk.com/desk',302],
  ['https://www.autoapplydesk.com/','https://autoapplydesk.com/',301],
  ['https://app.autoapplydesk.com/desk',null,200],
  ['https://autoapplydesk.com/',null,200],
  ['https://preview.example.org/desk',null,200]
 ]){
  const r=await worker.fetch(new Request(url),env);
  assert.equal(r.status,status);assert.equal(r.headers.get('Location'),location)
 }
});
test('Internships and degree-specific openings require matching preferences',()=>{
 const posting=title=>({...j,title});
 const intern={...p,level:'intern'};
 for(const t of ['High School Internship, Software Engineering','Data Analyst, Intern','PhD Data Scientist, Intern','Data Analyst Co-op']){
  assert.equal(rank(posting(t),p),null);
  assert.equal(rank(posting(t),{...p,level:'experienced'}),null)
 }
 assert.equal(rank(posting('PhD Data Scientist, Intern'),intern),null);
 assert.ok(rank(posting('PhD Data Scientist, Intern'),{...intern,degree:'phd'}));
 assert.ok(rank(posting('Data Analyst, Intern'),intern));
 assert.equal(rank(posting('Data Analyst, International'),intern),null);
 assert.ok(rank(posting('Software Engineer, New Grad'),p));
 assert.equal(rank(posting('Software Engineer, New Grad'),{...p,level:'experienced'}),null)
});
test('Worker + D1: preserve filters, replace and delete PDFs, retain records and pause safely',{skip:!run},async()=>{
 const a=client(),b=client()
 const key=f=>readFileSync(process.env.DESK_FIXTURES+'/local-extra-'+f,'utf8').trim()
 await a('login',{key:key('key')});await b('login',{key:key('second')})
 await a('profile',p)
 const old='%PDF-1.7\n% OLD PDF\n%%EOF',replacement=old.replace('OLD','NEW')
 const x=await a('pdf',old)
 let d=await a('desk')
 const filters={priority:['reddit'],excluded:['Microsoft'],limit:2}
 await a('filters',{revision:d.revision,filters})
 await a('profile',{...p,city:''})
 d=await a('desk')
 assert.deepEqual(d.profile.filters.excluded,['Microsoft'])
 assert.deepEqual(d.profile.filters.priority,['Reddit'])
 const original=d.recs[0].id
 await a('views',{jobs:[original]})
 d=await a('desk')
 assert.equal(d.recs.some(j=>j.id===original),false)
 assert.equal(d.previous.some(j=>j.id===original),true)
 await a('save',{job:original})
 await a('save',{job:original},400)
 assert.equal((await a('desk')).previous.some(j=>j.id===original),false)
 const y=await a('pdf',replacement)
 d=await a('desk')
 assert.equal(d.current,y.id)
 assert.equal(d.apps[0].pdf,x.id)
 await a('enable',{on:true,revision:d.revision})
 await a('remove',{id:x.id,revision:d.revision},400)
 await b('remove',{id:x.id,revision:0,confirm:true},409)
 await a('remove',{id:x.id,revision:d.revision,confirm:true})
 await a('pdf/'+x.id,null,404)
 await a('version',{id:x.id},404)
 d=await a('desk')
 assert.equal(d.enabled,true);assert.equal(d.files.length,1);assert.equal(d.apps.length,1)
 assert.equal(d.apps[0].status,'review')
 await a('swap',{id:d.apps[0].id,revision:d.revision})
 d=await a('desk')
 assert.equal(d.apps[0].pdf,y.id)
 await a('status',{id:d.apps[0].id,status:'reported'})
 await a('remove',{id:y.id,revision:d.revision,confirm:true})
 await a('pdf/'+y.id,null,404)
 d=await a('desk')
 assert.equal(d.enabled,false);assert.equal(d.current,null);assert.equal(d.files.length,0)
 assert.equal(d.apps[0].status,'reported');assert.equal(d.apps[0].pdf,y.id)
 const z=await a('pdf',replacement)
 assert.notEqual(y.id,z.id)
 await a('swap',{id:d.apps[0].id,revision:(await a('desk')).revision},409)
 await a('delete',{confirm:'DELETE'});await b('delete',{confirm:'DELETE'})
})

test('Worker + D1: two managed drafts, strict isolation, prior jobs and verified one-shot handoff',{skip:!run},async()=>{
 const a=client(),b=client(),c=client()
 for(const [who,key] of [[a,'manager'],[b,'recipient'],[c,'other']])await who('login',{key:readFileSync(process.env.DESK_FIXTURES+'/local-'+key,'utf8').trim()})
 const applicant={first:'Test',last:'Example',email:p.email,authorized:true}
 await a('candidates',{...applicant,authorized:false},400)
 const {uid}=await a('candidates',applicant),prefix='c/'+uid+'/'
 const second=(await a('candidates',{...applicant,email:'next@example.org'})).uid
 await a('candidates',{...applicant,email:p.email.toUpperCase()},409)
 await a('delete',{confirm:'DELETE'},409)
 assert.equal((await a('candidates')).length,2)
 assert.equal((await b('candidates')).length,0)
 await b(prefix+'desk',null,404)
 await a(prefix+'profile',{...p,...applicant,email:'other@example.org'},409)
 await a(prefix+'profile',{...p,...applicant,privacyOptions:{processing:true}},403)
 for(const path of ['permit','mail/start','queue','confirm-notices','candidates','delete','claim'])await a(prefix+path,{},403)
 await a(prefix+'profile',{...p,...applicant,fullHistory:true,employers:'Ex Inc',relocate:'yes'})
 const pdf='%PDF-1.7\n% PRIVATE DRAFT\n%%EOF'
 const file=(await a(prefix+'pdf',pdf)).id
 assert.equal(await a(prefix+'pdf/'+file),pdf)
 await a('pdf/'+file,null,404)
 await b(prefix+'pdf/'+file,null,404)
 await a('c/'+second+'/pdf/'+file,null,404)
 const d=await a(prefix+'desk')
 assert.equal(d.profile.test,false)
 assert.equal(d.profile.relocate,'yes')
 assert.equal(d.managed.email,p.email)
 assert.equal(d.mailbox,null)
 assert.equal((await a('desk')).profile,null)
 const rows=[{job:'stripe:987654',title:'Data Analyst',location:'Seattle',status:'reported',at:Date.now()-30000}]
 await a(prefix+'history',{revision:d.revision,rows:[{...rows[0],status:'submitted'}]},400)
 assert.equal((await a(prefix+'history',{revision:d.revision,rows})).added,1)
 assert.equal((await a(prefix+'history',{revision:d.revision,rows})).added,0)
 assert.equal((await a(prefix+'desk')).recs.some(j=>j.id===rows[0].job),false)
 const config={limit:20,excluded:[],priority:[]}
 await a(prefix+'filters',{filters:{...config,limit:21},revision:d.revision},409)
 await a(prefix+'filters',{filters:config,revision:d.revision})
 const staged=await a(prefix+'desk')
 assert.equal(staged.profile.filters.limit,20)
 assert.equal(staged.permit,null)
 await a(prefix+'permit',{filters:config,revision:staged.revision,accept:true},403)
 const issue=async()=>(await a(prefix+'transfer',{issue:true})).code
 const first=await issue()
 await a(prefix+'transfer',{issue:false})
 await b('claim',{code:first,accept:true},403)
 const code=await issue()
 await c('claim',{code,accept:true},403)
 await b('claim',{code,accept:false},400)
 await b('claim',{code,accept:true})
 await b('claim',{code,accept:true},403)
 await a(prefix+'desk',null,404)
 assert.equal(await b('pdf/'+file),pdf)
 const mine=await b('desk')
 assert.equal(mine.managed,null)
 assert.equal(mine.apps[0].status,'reported')
 assert.equal(mine.profile.fullHistory,true)
 assert.equal(mine.profile.filters.limit,20)
 assert.equal(mine.enabled,false)
 assert.equal(mine.permit,null)
 const other=(await a('candidates',applicant)).uid
 const another=(await a('c/'+other+'/transfer',{issue:true})).code
 await b('claim',{code:another,accept:true},409)
 assert.equal((await b('desk')).current,file)
 for(const id of [second,other])await a('c/'+id+'/discard',{confirm:'DELETE',revision:0})
 assert.equal((await a('candidates')).length,0)
 for(const user of [a,b,c])await user('delete',{confirm:'DELETE'})
})
