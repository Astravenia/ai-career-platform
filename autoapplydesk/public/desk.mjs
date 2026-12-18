import {zh,t,switcher} from './lang.mjs?v=240'
import {localize,txt} from './words.mjs?v=240'
import {activeFiles,chooseVersion,compareVersions,postAge,postLabel,companyMix,tracks} from './versions.mjs?v=240'
import {resumeInfo,extractSkills,compareSkills,ordered,phase,due,localDay,personalize} from './student.mjs'
import {privacyOptions,processingPolicies} from './privacy-options.mjs'
import {annual,yn,noticeRules,kbra} from './answers.mjs'
import {suggest,coverLetter} from './assistant.mjs'
import {readResume,showDraft,printDraft} from './tailor.mjs'
import {reviewSummary,report,weeklyCSV,listingNote,reason} from './report.mjs'
import {totals,onHold,recordState} from './progress.mjs'
import {provider} from './catalog.mjs'
import {searchJobs,recentDataJobs,dateMatches,freshResults} from './discovery.mjs'
import {sources,dataTrack} from './match.mjs'
import {dateLabel,eligible,calendarDate,workdayListing} from './freshness.mjs'
import {policy,permitted,maxAuto,companyNames,supported} from './policy.mjs';
import {roles} from './match.mjs';
const $=id=>document.getElementById(id),app=$('app'),modal=$('modal');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const logo='<a href="'+(location.hostname==='app.autoapplydesk.com'?'https://autoapplydesk.com/':'/')+'"><img src="/wordmark.svg" width="193" alt="AutoApplyDesk"></a>';
const paths={Overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',Jobs:'M11 3a8 8 0 1 0 0 16a8 8 0 1 0 0-16 M17 17l5 5',Applications:'M3 6h18v15H3z M8 6V3h8v3 M3 12h18 M10 12v2h4v-2',Resumes:'M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h5',Settings:'M3 7h4m4 0h10 M3 17h10m4 0h4 M7 5h4v4H7z M13 15h4v4h-4z',Exit:'M12 4H4v16h8 M10 12h12m-5-5 5 5-5 5',Upload:'M3 15v6h18v-6 M12 16V3 M6 9l6-6 6 6'};
const icon=(n,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[n]+'"/></svg>';
const btn=(label,act,style='btn',id='')=>'<button class="'+style+'" data-do="'+act+'" data-id="'+esc(id)+'">'+label+'</button>';
const nice=stamp=>stamp?new Date(stamp).toLocaleString(t('zh-CN','en-US'),{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Not run yet';
const names={offer:'Offer',rejected:'Rejected',queued:'Queued',filling:'Checking form',sending:'Submitting',submitted:'Site confirmed',confirmed:'Email confirmed',uncertain:'Check receipt',review:'Held after check',saved:'Saved',reported:'Submitted by you',test:'Test only',interview:'Interview',closed:'Closed'};
const tag=a=>'<span class="pill '+({confirmed:'green',submitted:'green',uncertain:'amber',review:'amber',saved:'gray',offer:'green',rejected:'gray',test:'gray',interview:'green',closed:'gray'}[recordState(a)]||'')+'">'+names[recordState(a)]+'</span>'+(a.outcome?'<span class="pill '+(a.outcome==='interview'?'green':'gray')+'">'+(a.outcome==='interview'?'Interview email':'Rejection email')+'</span>':'')
let returnApplication=null
let data,page='Overview',demo=document.documentElement.dataset.demo==='public'||location.hash==='#demo',filter='',toastTimer;
function notify(s){const el=$('toast');el.textContent=txt(s);el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4200)}
const params=new URLSearchParams(location.search),draft=params.get('candidate')
const scopedAPI=draft&&/^[a-f0-9-]{36}$/.test(draft)?'/api/c/'+draft+'/':'/api/'
const selfURL=draft?'/desk?candidate='+encodeURIComponent(draft):'/desk'
async function api(route,payload,headers={}){
 if(demo)throw Error('Sample workspace only. Sign in to access your own data.')
 if(params.has('candidate')&&scopedAPI==='/api/')throw Error('Invalid candidate.')
 const prefix=['login','config','logout'].includes(route)?'/api/':scopedAPI
 const opt=payload?{method:'POST',headers:{'Content-Type':'application/json','X-Desk':'1',...(data?.context&&!['login','logout'].includes(route)?{'X-Workspace':data.context}:{}),...headers},body:payload instanceof File?payload:JSON.stringify(payload)}:{};
 const r=await fetch(prefix+route,opt),o=await r.json();
 if(!r.ok&&o.code==='capacity'&&Number.isSafeInteger(o.resetAt))throw Error(o.error+' Next quota reset · '+new Date(o.resetAt).toLocaleString())
 if(!r.ok){if(r.status===401&&route!=='login')await signIn();throw Error(o.error||'Please try again.')}return o
}
const answerLink=['#answers','#answers-kbra','#privacy-options'].includes(location.hash)?location.hash:''
try{if(!demo&&answerLink)sessionStorage.setItem('answerLink',answerLink)}catch{}
const authStatus=new URLSearchParams(location.search).get('auth');
const messages={candidate:'Choose the Google account listed on the candidate draft. No transfer took place.',linked:'Gmail connected. You can disconnect at any time.',cancelled:'Google access was cancelled.',state:'This sign-in expired. Please start again.',scope:'Gmail permission was not granted. Reconnect to try again.',verify:'Use a verified Google account.',beta:'This account is not on the private beta list.',mismatch:'Choose the Gmail address saved in your application preferences.',exchange:'Could not finish Google authorization. Please try again.'};
if(authStatus&&!demo)history.replaceState(null,'',selfURL);
async function signIn(){
 const cfg=await api('config');data=null;
 app.innerHTML='<div class="loginLang">'+switcher()+'</div><main class="center"><section class="panel login">'+logo+'<h1>Open your workspace</h1><p>Free and open source · '+(cfg.open?'Open registration':'Hosted access by invitation')+' · <a href="/AutoApplyDesk-Source.zip" download>Source</a></p><p>Use the same Google account on any device. Your resume, preferences and history stay together.</p>'+(cfg.google?'<button class="btn primary" id="googleLogin">Continue with Google →</button><p class="mini">Sign-in only shares your identity and email. Connect Gmail separately if you want receipt matching.</p>':'<a class="btn primary" href="https://app.autoapplydesk.com/desk">Sign in on AutoApplyDesk →</a>')+'<details><summary>Use a private access key</summary><form id="login"><label>Private access key<input name="key" type="password" maxlength="128" autocomplete="current-password" required></label><button class="btn">Sign in →</button></form></details><p class="error" id="error">'+esc(messages[authStatus]||'')+'</p><div class="row"><a class="textlink" href="/demo" id="try">Try without signing in →</a><a href="/privacy" class="mini">Data & privacy</a></div></section></main>';
 localize(app)
 const go=async(b,input)=>{b.disabled=true;try{const out=await api('login',input);location.href=out.url||'/desk'}catch(e){$('error').textContent=e.message;b.disabled=false}};
 if($('googleLogin'))$('googleLogin').onclick=e=>go(e.currentTarget,{google:true});
 $('login').onsubmit=e=>{e.preventDefault();go(e.submitter,{key:e.target.key.value})}
}
function inbox(){
 if(demo||!data.google)return '';
 const m=data.mailbox;
 return '<section class="panel block"><div class="row"><h2>Gmail receipts</h2><span class="pill '+(m?.state==='linked'?'green':'gray')+'">'+(m?.state==='expired'?'Reconnect':m?.state==='retry'?'Retry pending':m?'Connected':'Optional')+'</span></div><p>'+(m?esc(m.email)+' · '+m.total+' matched · Last check '+nice(m.checked):'Google grants read-only access to the entire mailbox. We check recent application confirmation headers for tracked roles. We never send or delete mail.')+'</p><div class="actions">'+(!m||m.state==='expired'?btn(m?'Reconnect Gmail':'Connect Gmail','connect','btn primary'):btn('Check now','sync'))+(m?btn('Disconnect','unlink','textlink'):'')+'</div>'+(m&&!data.managed?'<p class="mini">Also match interview and rejection subjects for tracked roles from the last 45 days. No message bodies or attachments are read.</p>'+btn(data.track?'Stop tracking outcomes':'Track interview and rejection emails','outcomes','textlink'):'')+'<p class="mini">A dedicated job-search account is recommended. During testing Google may require reconnection after 7 days. <a href="/privacy">Privacy</a></p></section>'
}
function sample(){
 const now=Date.now(),day=86400000,company=['Stripe','Figma','Airbnb'];
 const jobs=Array.from({length:15},(_,i)=>({id:String(i),company:company[i%3],location:['Seattle, WA','New York, NY','US Remote'][i%3],title:['Data Analyst, Growth','Product Data Scientist','Analytics Engineer','Data Analyst, Payments','Data Scientist, Platform','Data Analyst, Marketing','Business Data Analyst'][i%7],score:94-i,reason:'US · SQL · Python',published:now-([0.3,2,11][i%3])*day,dated:1,created:now-Math.floor(i/2.2)*day,pdf:'sample',detail:'Illustrative data for the demo. No application was submitted.',channel:'example',status:['review','reported','interview','review','reported'][i%5]}));
 const example={previous:[],supported,mailbox:{state:'linked',email:'alex@example.org'},profile:{first:'Alex',last:'Chen',phone:'2065550100',name:'Alex Chen',email:'alex@example.org',roles:['Data Analyst','Data Scientist'],level:'graduate',daily:5,city:'',work:'yes',sponsor:'yes',remote:'any'},apps:jobs.slice(0,8).map((j,i)=>({...j,job:'sample:'+i,updated:j.created,...(i===1?{note:'Check in with the recruiter',followUp:localDay()}:i===6?{status:'offer'}:{})})),recs:jobs.slice(8).map((j,i)=>{const {status,channel,detail,...job}=j;return personalize({...job,published:now-(i+1)*day/3,skillTags:JSON.stringify([['SQL','Python','Power BI'],['Python','A/B testing'],['SQL','Tableau']][i%3])},['SQL','Python','Tableau'])}),files:[{id:'sample',filename:'Alex-Chen-Data.pdf',created:now-8*day,skills:'["SQL","Python","Tableau"]'}],enabled:true,current:'sample',last:now-9*60000,meta:{tick:now-60000,stripe:now-900000},log:[{at:now-9*60000,trigger:'scheduled',summary:'2 added for review'}]}
 example.profile.roles.push('Machine Learning Engineer')
 example.files[0].track='DA'
 example.files.push({id:'ds',filename:'Alex-DS.pdf',track:'DS',created:now-day,skills:'["Python","SQL","A/B testing","R"]'},{id:'mle',filename:'Alex-MLE.pdf',track:'MLE',created:now-day,skills:'["Python","PyTorch","AWS"]'})
 const profiles=activeFiles(example.files,example.current)
 example.recs=example.recs.map((j,i)=>chooseVersion({...j,...[
 {title:'Data Scientist, Growth',skillTags:'["SQL","Python","A/B testing"]'},
 {title:'Machine Learning Engineer',skillTags:'["Python","PyTorch","AWS"]'},
 {title:'Data Analyst, Marketing',skillTags:'["SQL","Tableau"]'}
 ][i],published:i===1?now-18*3600000:i===5?now-13*day:i===6?null:j.published,dated:i===6?0:1},profiles,example.current))
 return example
}
let lastPermit,permitView
function rowReason(j){
 if(lastPermit!==data.permit){
  lastPermit=data.permit
  permitView=lastPermit?{...lastPermit,firms:new Set(JSON.parse(lastPermit.companies))}:null
 }
 if(onHold(j))return j.detail||reason(j,permitView)
 if(j.status!=='review')return ''
 if(j.channel==='manual')return 'Added by you'
 if(!data.permit&&!j.stage)return 'Saved for review'
 if(!data.enabled&&j.detail?.startsWith('Matched your search.'))return 'Search paused'
 return reason(j,permitView)
}
function choices(){return activeFiles(data.files,data.current)}
const trackLabel=k=>tracks[k]?k:t('通用','General')
const fileFor=j=>data.files.find(f=>f.id===(j.pdf||(!j.status?data.current:null)))
const roleLabels={'Data Analyst':'数据分析师','Data Scientist':'数据科学家','Machine Learning Engineer':'机器学习工程师','Analytics Engineer':'分析工程师','Business Analyst':'商业分析师','Data Engineer':'数据工程师','Software Engineer':'软件工程师'}
const roleName=x=>t(roleLabels[x]||x,x)
function jobReason(j){
 const risk={'Employer restrictions':'雇主有限制条件','Sponsorship restriction':'需确认签证支持','Experience requirement':'请核对经验要求'}
 const common=j.shared?.length?(j.source==='title'?t('标题技能','Title skills'):t('技能重合','Matching skills'))+' · '+j.shared.join(' / '):''
 const warning=j.caution?t(risk[j.caution]||j.caution,j.caution):String(j.risk||'').includes('sponsor')?t('请核对签证支持','Check sponsorship'):''
 return [j.explore?t('其他方向','Outside preferences'):j.related?t('相关岗位','Related role'):'',common,warning].filter(Boolean).join(' · ')
}
function locationShort(location){
 const places=String(location||'').split(' · ')
 return places.length>2?places.slice(0,2).join(' / ')+t(' 等 '+places.length+' 地',' +'+(places.length-2)+' more'):location
}
function item(j,recs=false,top=false){
 const file=fileFor(j),reason=recs?jobReason(j):''
 const badge=j.channel==='manual'?t('自行添加','Added manually'):postLabel(j,zh)
 const linked=file?'<span class="fileHint">'+(recs?t('推荐简历','Use'):t('关联简历','Resume'))+' · '+trackLabel(file.track)+' / '+esc(file.filename)+'</span>':''
 const age='<span class="age '+postAge(j)+'">'+esc(badge)+'</span>'
 return '<article class="entry job24"'+(recs?' data-posting="'+esc(j.id)+'"':'')+'><div class="company"><span class="tile">'+esc(j.company[0])+'</span><div class="jobText"><strong data-raw>'+esc(j.title)+'</strong><div class="byline"><b data-raw>'+esc(j.company)+'</b><span data-raw>'+esc(locationShort(j.location))+'</span>'+age+'</div>'+linked+(reason?'<span class="mini">'+esc(reason)+'</span>':'')+(!recs&&j.followUp?'<span class="mini '+(due(j)?'due':'')+'">'+t('跟进','Follow up')+' · '+esc(j.followUp)+'</span>':'')+'</div></div><div class="actions">'+(recs?(j.explore?'':'<span class="pill">'+t('匹配分 ','Fit ')+j.score+'</span>')+(data.current&&data.profile?btn('Save','bookmark','btn',j.id):''):tag(j))+btn('Details →',recs?top?'pick':'job':'detail','textlink subtle',j.id)+'</div></article>'
}
function comparison(j){
 const options=compareVersions(j,choices(),data.current)
 if(!options.length)return ''
 const best=options[0]
 const intro=options.length===1?t('目前只启用了一份简历，所有岗位都会使用这份。','One active resume covers all roles.'):best.points===options[1].points?t('匹配依据相同，优先使用默认简历，再按固定顺序排列。','Equal evidence. The default wins ties, followed by a stable order.'):best.source==='description'?t('优先比较职位描述中的技能，再考虑简历方向。','Skill overlap with the description carries the most weight.'):best.source==='title'?t('暂时根据岗位名称中的技能和方向推荐。','Based on title keywords and resume focus.'):t('缺少职位技能信息，暂按方向和简历技能推荐。','Based on role and resume skills. No listing skills available.')
 return '<section class="compare24"><h3>'+t('这个岗位用哪份简历？','Which resume should I use?')+'</h3><p>'+intro+'</p>'+options.map((o,i)=>{
  const evidence=[o.role?t('方向一致','Role match'):'',o.shared.length?t('命中 ','Matched ')+o.shared.join(' / '):'',o.other.length?t('未识别到 ','Not detected: ')+o.other.join(' / '):'',o.source==='role'&&o.related.length?t('相关技能 ','Related skills: ')+o.related.join(' / '):''].filter(Boolean).join(' · ')
  return '<div class="cvOption"><div><b data-raw>'+trackLabel(o.track)+' / '+esc(o.filename)+'</b><p>'+esc(evidence||t('暂无更多匹配依据','No additional evidence'))+'</p></div>'+(i?'':'<span class="pill green">'+t('推荐','Best pick')+'</span>')+'</div>'
 }).join('')+'</section>'
}
function rerankDemo(){
 data.recs=data.recs.map(j=>chooseVersion(j,choices(),data.current))
}
function uploadBox(k){
 const f=data.files.find(x=>x.track===k)
 const hints={DS:t('统计建模、实验设计、因果推断','Modeling, experiments, causal inference'),MLE:t('模型部署、推理优化、训练管线','Serving, inference, training pipelines'),DA:t('SQL、指标分析、可视化','SQL, metrics, dashboards')}
 const name=tracks[k]?roleName(tracks[k]):t('通用简历','General resume')
 return '<form class="cvSlot '+(f?'ready':'')+'" data-upload="'+k+'" id="'+(tracks[k]?'upload-'+k:'upload')+'"><div class="row"><b>'+trackLabel(k)+'</b>'+(f?'<span class="pill green">'+t('已启用','Active')+'</span>':icon('Upload',19))+'</div><h3>'+name+'</h3><p>'+esc(hints[k]||t('只有一份简历也可以，从这里开始。','Start here with just one PDF.'))+'</p><div class="slotFile" data-raw>'+esc(f?.filename||'')+'</div><label class="pickPDF"><span>'+t('选择 PDF','Choose PDF')+'</span><input type="file" aria-label="'+k+' PDF" name="file" required accept="application/pdf,.pdf"></label><button class="btn primary">'+(demo?t('试用此版本','Try this PDF'):f?t('替换简历','Replace PDF'):t('上传简历','Upload resume'))+'</button></form>'
}
function resumes(){
 const files=choices()
 return '<section class="panel block library24"><h2>'+t('按求职方向准备简历','Resumes by role')+'</h2><p>'+t('只传一份就能开始。有多个方向时，建议分别突出项目和技能。每个方向启用一份，系统会为每个岗位选出最匹配的版本。','One resume is enough. For multiple roles, highlight different projects and skills. We compare one active PDF per track for every opening.')+'</p><div class="slots">'+['general','DS','MLE','DA'].map(uploadBox).join('')+'</div><p class="mini">PDF · 1.5 MB · '+t('最多 10 页。','Up to 10 pages. ')+(demo?t('演示仅在本页读取技能，刷新后恢复示例。','Only skill tags are used locally. Refresh to reset.'):t('新上传的版本会成为默认简历。同方向旧文件会保留在历史记录中。','Uploads become the default. Older versions stay in your history.'))+'</p>'+(!demo&&!data.profile?.searchOnly&&data.profile?'<p class="mini due">'+t('更换或指定简历会暂停搜索和自动投递，需重新授权。','Changing resumes pauses search and auto-apply. Reauthorize to resume.')+'</p>':'')+(data.current?'<div class="actions">'+btn(data.profile?'See my matches':'Set preferences',data.managed&&!data.profile?'Settings':'Overview','btn primary')+'</div>':'')+'</section>'+
 (data.files.length?'<section class="panel block"><h2>'+t('简历与历史版本','Your resume library')+'</h2>'+data.files.map(f=>{
  const active=files.some(x=>x.id===f.id),count=records().filter(j=>j.pdf===f.id).length
  return '<article class="entry resume-row"><div><strong data-raw>'+esc(f.filename)+'</strong><span class="mini">'+(active?trackLabel(f.track):t('历史版本','Archived'))+(data.current===f.id?t(' · 默认',' · Default'):'')+' · '+t(count+' 个关联岗位',count+' linked jobs')+'</span><span class="mini" data-raw>'+esc(JSON.parse(f.skills).join(' · '))+'</span></div><div class="actions">'+(demo?'':'<select aria-label="'+t('指定方向','Assign track')+'" data-assign="'+esc(f.id)+'"><option value="">'+t('指定方向…','Assign track…')+'</option>'+['general','DS','MLE','DA'].map(k=>'<option value="'+k+'">'+trackLabel(k)+'</option>').join('')+'</select>')+(f.id===data.current?'':btn('Use this version','version','btn',f.id))+fileLink(f)+(demo?'':btn('Delete','remove','danger subtle',f.id))+'</div></article>'
 }).join('')+'</section>':'')
}
function empty(h,p,act,label){return '<div class="empty"><h3>'+h+'</h3><p>'+p+'</p>'+(act?btn(label,act):'')+'</div>'}
function schedule(){
 const on=data.enabled,ready=data.profile&&data.current
 const description=!ready?t('上传简历并填写求职偏好后即可开启。','Upload a resume and set your preferences first.'):data.permit?t('已单独授权云端投递，仅使用授权时的简历。暂停搜索也会暂停自动投递。','Cloud submissions use only the authorized PDF. Pausing search also pauses submissions.'):t('每天最多收藏 '+data.profile.daily+' 个新岗位，不会自动提交。','Save up to '+data.profile.daily+' new matches daily. No submissions.')
 return '<div class="panel block"><div class="row"><h2>Scheduled search</h2><span class="pill '+(on?'green':'gray')+'">'+(on?'● On':'Paused')+'</span></div><p>'+description+'</p><p class="mini">'+t('上次搜索','Last search')+' · '+(data.last?nice(data.last):t('还未运行','Not run yet'))+'</p><br><div class="actions">'+(ready?btn(on?'Pause search':'Enable search','toggle',on?'btn':'btn primary')+(on?btn('Run now','run','textlink'):''):btn('Set up your desk',data.current?'Settings':'Resumes','btn primary'))+'</div></div>'
}
function privacySetup(p){
 return '<div id="privacyChoices" class="wide section16"><h3>Privacy preferences</h3><p>Choose once for supported Greenhouse questions. These choices apply only to applications you authorize. Leave unchecked to review each request.</p>'+
 Object.entries(privacyOptions).map(([k,label])=>'<label class="ticks"><input type="checkbox" name="privacy_'+k+'" '+(p.privacyOptions?.[k]?'checked':'')+'>'+esc(label)+'</label>').join('')+
 '<details><summary>What can be answered automatically?</summary><p>Only explicit evaluation-only consent and these processing acknowledgments. Other purposes, storage for future jobs, new terms and statements that you have read a notice stay in review. The search continues with other eligible jobs.</p>'+
 Object.values(processingPolicies).map(x=>'<p>'+esc(x.label)+' <a class="textlink" target="_blank" rel="noopener noreferrer" href="'+esc(x.link)+'">View policy ↗</a></p>').join('')+'</details></div>'
}
function noticeInbox(){
 const groups=Object.entries(data.noticeInbox||{})
 if(!groups.length)return ''
 const total=groups.reduce((n,[,ids])=>n+ids.length,0)
 return '<section class="panel block privacy17"><div class="row"><h2>Privacy notices</h2><span class="pill amber">'+total+' pending</span></div>'+
 '<p>Auto-apply continues with other jobs. Read the linked documents, then select the statements that apply. Each selection covers that employer’s unchanged notice for eligible applications.</p>'+
 '<form id="notice-batch">'+groups.map(([board,ids])=>{
  const rule=noticeRules[board]
  return '<div class="notice-item"><b>'+esc(rule.company)+' · '+ids.length+' pending</b><p class="mini">'+esc(data.apps.filter(j=>ids.includes(j.id)).map(j=>j.title).join(' · '))+'</p><p>'+noticeLinks(board)+'</p><p class="mini">'+esc(rule.prompt)+'</p><label class="ticks"><input type="checkbox" disabled name="'+board+'">'+esc(rule.scope)+'</label><p class="mini" role="status">Checking current version…</p></div>'
 }).join('')+'<p class="mini">Selected jobs return to automatic checks under the existing schedule and limit. You can revoke saved confirmations in Settings.</p><button class="btn primary" disabled>Confirm selected notices & resume checks</button><p class="error" role="alert"></p></form></section>'
}
function bindNoticeInbox(){
 const form=$('notice-batch')
 if(!form)return
 const button=form.querySelector('button'),revision=data.revision
 const refresh=()=>{button.disabled=!form.querySelector('input:checked:not(:disabled)')}
 for(const input of form.querySelectorAll('input')){
  input.onchange=refresh
  const msg=input.closest('.notice-item').querySelector('[role=status]')
  api('notice?board='+encodeURIComponent(input.name)).then(({version})=>{
   if(!version)throw Error()
   input.value=version;input.disabled=false;msg.textContent=''
  }).catch(()=>{msg.textContent='Unable to check the version. Refresh later or review the job separately.'})
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  const versions=Object.fromEntries(new FormData(form))
  if(!Object.keys(versions).length)return
  button.disabled=true
  try{
   const result=await api('confirm-notices',{versions,accept:true,revision})
   await load();notify(result.count+' returned for automatic checks. No submission counted yet.')
  }catch(err){form.querySelector('[role=alert]').textContent=err.message;refresh()}
 }
}
function weekly(){
 const r=report(data.apps,data.permit)
 const lag=key=>!data.meta?.[key]||Date.now()-data.meta[key]>600000
 const warning=demo||!data.enabled?'':lag('tick')?'Search scheduler delayed. New matches may be missing.':data.permit&&lag('dispatch-tick')?'Application queue delayed. Check receipts before trying again.':''
 const latest=data.log?.find(l=>l.summary.includes('direct matches')||l.summary.includes('role matches'))
 return '<section class="panel block weekly"><div class="row"><h2>Last 7 days · UTC</h2>'+btn('Weekly CSV','weekly')+'</div>'+
 (warning?'<p role="alert"><strong>'+esc(warning)+'</strong></p>':'')+
 '<p>'+(r.rate===null?'No completed automated checks yet.':r.success+' confirmed automatic submissions from '+r.checked+' completed checks ('+r.rate+'%).')+' The rate includes holds and uncertain sends. It excludes unattempted roles.</p>'+
 (latest?'<p class="mini">'+esc(nice(latest.at)+' · '+latest.summary)+'</p>':'')+
 '<div class="scroller"><table><thead><tr><th>Date</th><th>Auto</th><th>Site</th><th>Email</th><th>Held</th><th>Saved</th><th>Uncertain</th><th>Interview</th><th>Rejection</th></tr></thead><tbody>'+
 r.days.map(d=>'<tr><th>'+d.date.slice(5)+'</th>'+['auto','sites','email','review','saved','uncertain','interviews','rejections'].map(k=>'<td>'+d[k]+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
 '<p class="mini">Site and email can overlap. Held means a check stopped before submission. Saved includes bookmarks and pending matches. Both use the latest record update. Mail outcomes are suggestions based on authenticated subject lines. Check your inbox for details. Auto includes site or email evidence. Imported reports alone do not count.</p>'+
 '<p class="mini">Days with automatic checks · '+r.activeDays+'/7　Sent within 24h · '+r.firstDay+'　Days above 20 automatic sends · '+r.overLimit+'</p>'+
 '<p class="mini">Potential repeats · '+r.repeats+'　Sent at 7+ days · '+r.stale+'　Unknown age at send · '+r.unknown+'</p>'+
 (Object.keys(r.groups).length?'<details><summary>Why jobs were held or saved</summary>'+Object.entries(r.groups).sort((a,b)=>b[1]-a[1]).map(([k,n])=>'<div class="entry"><span>'+esc(k)+'</span><b>'+n+'</b></div>').join('')+'</details>':'')+'</section>'
}
function services(){
 if(data.managed||demo||!data.identity)return ''
 return '<section class="panel block"><h2>Operator access</h2><p>Give another verified account time-limited access to recent job statuses, search refresh and emergency pause. Only you can edit answers, change scope, connect Gmail or authorize applications.</p>'+btn('Manage access','access')+'</section>'
}
async function permissions(){
 const info=await api('access',{action:'list'})
 modal.innerHTML='<div class="row"><h2>Operator access</h2>'+btn('Close ×','close','textlink')+'</div><p>Operators see the last 50 company names, job titles and statuses. They can refresh an enabled search or pause auto-apply. No files, answers, mailbox or submission controls are shared.</p>'+
 info.mine.map(x=>'<div class="entry"><span>'+esc(x.email)+' · through '+nice(x.expires)+(x.last_used?' · last used '+nice(x.last_used):'')+'</span>'+btn('Revoke','revoke','btn',x.id)+'</div>').join('')+
 '<form class="setup" id="grant20"><label class="wide">Operator’s verified Google email<input type="email" name="email" required></label><label>Duration<select name="days"><option>7</option><option>30</option><option>90</option></select></label><button class="btn primary">Grant access</button><p class="wide" role="alert"></p></form>'+
 (info.clients.length?'<h3>Shared with me</h3>'+info.clients.map(x=>'<div class="entry"><span>'+esc(x.email)+' · '+nice(x.expires)+'</span>'+btn('View status','inspect','btn',x.id)+'</div>').join(''):'')+'<div id="shared20"></div>'
 if(!modal.open)modal.showModal()
 $('grant20').onsubmit=async e=>{
  e.preventDefault()
  const b=Object.fromEntries(new FormData(e.target))
  if(!confirm('Share tracking and pause controls with '+b.email+' for '+b.days+' days?'))return
  try{await api('access',{...b,days:Number(b.days),action:'grant',confirm:true});await permissions()}catch(err){$('grant20').querySelector('[role=alert]').textContent=err.message}
 }
}
async function showOps(result){
 const r=result||await api('operations')
 const stat=r.stats
 const n=x=>Number(x||0).toLocaleString('en-US')
 const rate=r.checks?Math.round(r.success/r.checks*1000)/10+'%':'No completed checks'
 const pulse=k=>!stat[k]?'No signal':nice(stat[k])+(r.at-stat[k]>600000?' · delayed':'')
 const pct=100*(stat.launches||0)/r.dailyLaunchLimit
 const block=(name,entries)=>'<h3>'+name+'</h3>'+entries.map(([k,v])=>'<div class="entry"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>').join('')
 const warn=[pct>=80?'Browser usage above 80%':null,stat.errors?'Task errors recorded':null,r.uncertain?'Check uncertain sends':null,r.disconnected?'Mailbox attention required':null,...['tick','dispatch-tick'].filter(k=>!stat[k]||r.at-stat[k]>600000).map(k=>'Delayed · '+k)].filter(Boolean)
 modal.innerHTML='<div class="row"><h2>Operations</h2>'+btn('Close ×','close','textlink')+'</div><p>UTC day · '+esc(new Date(r.at).toISOString().slice(0,10))+' · '+(r.distributed?'Cloudflare Queues':'Direct scheduling')+'</p>'+
 (warn.length?'<p role="alert" class="notice">'+esc(warn.join(' · '))+'</p>':'')+
 block('Pilot activity',[['Workspaces, including drafts',n(r.users)],['Scheduled searches',n(r.searches)],['Unexpired grants',n(r.permits)],['Verified automatic sends',n(r.success)],['Completed checks',n(r.checks)],['Automation rate',rate],['Needs review after check',n(r.holds)],['Uncertain',n(r.uncertain)]])+
 block('Service health',[['Search cycle',pulse('tick')],['Dispatch cycle',pulse('dispatch-tick')],['Last message processed',nice(stat['consumer-tick'])||'Idle'],['Published',n(stat.published)],['Processed',n(stat.done)],['Ignored duplicates',n(stat.duplicate)],['Expired or skipped',n((stat.expired||0)+(stat.skipped||0))],['Task errors',n(stat.errors)],['Mailboxes requiring attention',n(r.disconnected)]])+
 block('Browser usage',[['Starts',n(stat.launches)+' / '+n(r.dailyLaunchLimit)],['Session seconds',n(r.seconds)],['Estimated time cost','$'+(r.seconds*0.09/3600).toFixed(4)]])+
 '<progress max="100" value="'+Math.min(100,pct)+'"></progress><p class="mini">Time cost uses $0.09 per browser hour before included hours. It excludes concurrency, storage, requests, and other charges. This is not a bill.</p>'+
 (r.secondsByUser.length?block('Highest usage · anonymous',r.secondsByUser.map((s,i)=>['Workspace '+(i+1),n(s)+'s · $'+(s*0.09/3600).toFixed(4)])):'')+
 '<h3>Free registration · '+esc(r.signup)+'</h3>'+(r.signup==='Open'?'<p>Anyone with a verified Google account can register. The public demo requires no account. Gmail access is separate.</p>':'<p>Allow an email to register with Google for 14 days. Existing testers retain access. No email is sent. Google testing restrictions still apply. Withdrawing a dashboard invitation blocks the next login through that invitation.</p><form id="invite21" class="setup"><label class="wide">Google email<input type="email" name="email" required maxlength="254"></label><button class="btn primary" value="invite">Allow registration</button><button class="btn" value="withdraw">Withdraw invite</button></form><p id="answer21" role="status"></p>')+btn('Refresh metrics','ops','textlink')
 if(!modal.open)modal.showModal()
 if(!$('invite21'))return
 $('invite21').onsubmit=async e=>{
  e.preventDefault()
  const b=e.submitter
  if(!b)return
  b.disabled=true
  try{
   const kind=b.value
   const res=await api('operations',{email:new FormData(e.target).get('email'),kind})
   await showOps(res);$('answer21').textContent=kind==='invite'?'Registration enabled.':'Invitation withdrawn.'
  }catch(err){if($('answer21'))$('answer21').textContent=err.message}
  finally{b.disabled=false}
 }
}
function handoffPanel(jobs){
 if(data.managed||!data.profile||!data.current)return ''
 const now=Date.now(),week=7*86400000
 const supportedNames=new Set(data.supported||[])
 const current=j=>j.url&&j.channel!=='sandbox'&&!j.receiptAt&&!data.profile.filters?.excluded?.includes(j.company)&&
  (j.published?j.published<=now&&now-j.published<week:j.first_seen<=now&&now-j.first_seen<week)
 const holds=jobs.filter(j=>current(j)&&j.pdf===data.current&&
  (onHold(j)||j.status==='review'&&!j.stage&&j.detail?.startsWith('Saved for manual review.'))&&
  !/closed|no longer|stale|unavailable|not current|restriction|years of experience|prior experience/i.test(j.detail||''))
 const assistedJobs=data.recs.filter(j=>current(j)&&!j.related&&!j.explore&&!j.caution&&!supportedNames.has(j.company))
 if(!holds.length&&!assistedJobs.length)return ''
 const row=(j,saved)=>'<div class="entry"><div><strong>'+esc(j.title)+'</strong><p class="mini">'+esc(j.company)+' · '+esc(dateLabel(j))+'</p><p>'+esc(saved?(onHold(j)?j.detail:'Saved for manual review'):'This form opens on the employer site.')+'</p></div>'+btn(saved?'Continue':'Save & continue',saved?'continue-hold':'save-handoff','btn',j.id)+'</div>'
 return '<section class="panel block"><div class="row"><h2>Finish on employer sites</h2>'+btn('All records','Applications','textlink')+'</div><p>'+holds.length+' saved or held · '+assistedJobs.length+' new matches for manual submission</p><p class="mini">Save a job to remove it from automatic selection. Open the form, copy confirmed details and attach the PDF. A new form may start blank. Report only after seeing confirmation.</p><div class="list">'+holds.slice(0,3).map(j=>row(j,true)).join('')+assistedJobs.slice(0,3).map(j=>row(j,false)).join('')+'</div></section>'
}
function heldChecks(jobs){
 const stopped=jobs.filter(onHold).sort((a,b)=>b.updated-a.updated)
 if(!stopped.length)return ''
 return '<section class="panel block"><div class="row"><h2>Held after check · '+stopped.length+'</h2>'+(demo||data.managed?'':btn('Refresh reasons','refresh-holds','textlink'))+btn('View holds','held-list','textlink')+'</div><p class="mini">No confirmed submission. The search continues while slots are available.</p><div class="list">'+stopped.slice(0,4).map(j=>item(j)).join('')+'</div></section>'
}
function recentPool(){
 return recentDataJobs(data.recs||[],data.previous||[])
}
function employerLink(j){
 if(demo||data.managed||!j.url||j.status||j.stage||j.receiptAt)return ''
 const board=j.id.split(':')[0]
 if(!Object.hasOwn(sources,board)||!['workday','smartrecruiters'].includes(provider(board))||!/^https:\/\//i.test(j.url))return ''
 return '<a href="'+esc(pathToForm(j))+'" class="textlink" target="_blank" rel="noopener noreferrer">Employer site ↗</a>'
}
function overview(){
 const jobs=data.apps.filter(j=>j.channel!=='sandbox');
 const count=totals(jobs)
 const stats=[['Successful submissions',count.success],['Email confirmations',count.email],['Held after check',count.review],['Uncertain',count.uncertain]]
 const goal=data.permit?.limit_n
 const progress='<div class="progress15"><div class="row"><strong>Auto-apply today · UTC</strong><b>'+count.today+(goal?' / '+goal:'')+' submitted</b></div>'+(goal?'<progress max="'+goal+'" value="'+Math.min(count.today,goal)+'"></progress>':'')+'<p class="mini">'+count.held+' reserved pending confirmation · '+count.processing+' processing. A check that stops before submission frees a slot. Site or email confirmation counts once.</p></div>'
 const pending=jobs.some(j=>['queued','filling','sending','uncertain'].includes(j.status))
 const advanced=demo?'':controls()
 return (data.admin?'<div class="notice">'+btn('Operations','ops','textlink')+'</div>':'')+
 (data.permit&&data.mailbox?.state!=='linked'?'<div class="notice">Mailbox unavailable. Sending is blocked until the connection is restored.</div>':'')+
 (data.permit||pending?advanced:'')+noticeInbox()+
 (quickSetup()||matchesPanel())+
 (data.profile&&data.current?'<div class="searchRow">'+schedule()+'<div class="panel block"><h2>Search preferences</h2><p>'+esc(data.profile.roles.map(roleName).join(' · '))+'</p><p>'+esc(data.profile.city||t('美国','United States'))+' · '+({intern:t('实习','Internships'),graduate:t('应届与初级','Early career'),experienced:t('有工作经验','Experienced')})[data.profile.level]+'</p><div class="actions">'+btn('Edit preferences',data.profile.searchOnly?'edit-search':'Settings','textlink')+btn('Fresh data jobs →','fresh-list','textlink')+'</div></div></div>':'')+
 (jobs.length||data.profile?trackerStats()+'<section class="panel block tracker"><div class="row"><h2>Recent activity</h2>'+btn('View tracker →','Applications','textlink')+'</div><div class="list">'+(jobs.slice().sort((a,b)=>b.updated-a.updated).slice(0,3).map(j=>item(j)).join('')||empty('No records yet','Save a job or add one from another site.','Applications','Open tracker'))+'</div></section>':'')+
 (data.permit||pending||count.review?heldChecks(jobs)+handoffPanel(jobs):'')+
 (data.profile&&!data.profile.searchOnly&&advanced?'<details class="fold"><summary>Advanced settings · '+(data.permit||pending?'Submission activity':'Optional auto-apply')+'</summary>'+(data.permit||pending?'':advanced)+'<div class="stats panel">'+stats.map(([s,n])=>'<div class="stat">'+s+'<strong>'+n+'</strong></div>').join('')+'</div>'+progress+weekly()+'</details>':'')
}
function deleteResume(id){
 const file=data.files.find(f=>f.id===id)
 if(!file)return
 const revision=data.revision
 const count=data.apps.filter(a=>a.pdf===id&&a.channel!=='sandbox').length
 modal.innerHTML='<h2>Delete this resume?</h2><p class="break"><b>'+esc(file.filename)+'</b> · '+nice(file.created)+'</p><p>This permanently removes the saved PDF from your workspace. You cannot undo this.</p>'+(id===data.current?'<p>Search and auto-apply will pause. Pending attempts will be canceled. No other resume will be selected automatically.</p>':'')+(count?'<p>'+count+' linked job record(s) will keep their status and history. Files already sent to employers cannot be recalled.</p>':'')+'<p class="error" role="alert" id="delete-error"></p><div class="actions">'+btn('Cancel','close','btn')+'<button class="btn delete-confirm" id="delete-resume" type="button">Delete resume</button></div>'
 modal.showModal()
 $('delete-resume').onclick=async e=>{
  if(demo){modal.close();return notify('Demo only. No resume was deleted.')}
  e.currentTarget.disabled=true
  try{await api('remove',{id,revision,confirm:true});modal.close();await load();notify('Resume deleted.')}
  catch(err){if(modal.open){$('delete-error').textContent=err.message;$('delete-resume').disabled=false}else notify(err.message)}
 }
}
function fileLink(f){return demo?'': '<a class="btn" href="'+scopedAPI+'pdf/'+f.id+'" download="'+esc(f.filename)+'">Download</a>'}
function reusable(p){
 return [['Preferred first name',p.preferredFirst],['US ZIP',p.postal],['Age 18+',yn(p.adult)],['Availability',p.availability],['Annual base',annual(p.annualBase)],['Annual total',annual(p.annualTotal)],['Sponsorship now',yn(p.sponsorNow)],['Sponsorship later',yn(p.sponsorFuture)],['Relocation',yn(p.relocate)],['New York office',yn(p.nyOffice)],['Portfolio',p.portfolio]].filter(x=>x[1])
}
function noticeLinks(board){
 return noticeRules[board].links.map(([name,url])=>'<a class="textlink" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(name)+' ↗</a>').join(' · ')
}
function employerCard(board,p,input,optional){
 const rule=noticeRules[board],saved=p.notices?.[board]
 const extra=board!==kbra?'':'<div class="setup">'+optional('kbraReferred','Referred by a current KBRA employee?')+optional('kbraConflict','Outside activities that could conflict with KBRA?')+'<div id="referrerBox" hidden>'+input('kbraReferrer','KBRA employee name')+'</div><div id="conflictBox" hidden>'+input('kbraDisclosure','Outside activities to disclose to KBRA')+'</div></div>'
 return '<details class="wide employer16" data-company="'+board+'"><summary>'+esc(rule.company)+(saved?' · Saved on '+esc(nice(saved.at)):' · Optional')+'</summary>'+extra+
 '<p class="mini">'+esc(rule.prompt)+'</p><p>'+noticeLinks(board)+'</p><p class="mini" role="status"></p>'+
 (saved?'<label class="ticks"><input type="checkbox" checked name="read_'+board+'" value="keep">Keep my previous confirmation for the same version only.</label>':'')+
 '<div hidden class="verify16"><label class="ticks"><input type="checkbox" disabled name="read_'+board+'">'+esc(rule.scope)+' Reuse this acknowledgment for this employer only while the notices and question remain unchanged.</label></div></details>'
}
function bindAnswers(){
 const form=$('prefs')
 if(!form)return
 if(data.managed){
  for(const k of ['first','last','email'])form.elements[k].readOnly=true
  form.elements.test.closest('label').hidden=true
  form.elements.test.closest('label').nextElementSibling.hidden=true
 }
 for(const [k,n] of Object.entries({preferredFirst:55,availability:120,portfolio:240,postal:12,annualBase:40,annualTotal:40}))form.elements[k].maxLength=n
 for(const [field,box] of [['kbraReferred','referrerBox'],['kbraConflict','conflictBox']]){
  const s=form.elements[field],div=$(box),input=div.querySelector('input')
  input.maxLength=field==='kbraReferred'?100:600
  s.onchange=()=>{div.hidden=input.disabled=s.value!=='yes';input.required=!div.hidden}
  s.onchange()
 }
 for(const card of form.querySelectorAll('[data-company]')){
  const board=card.dataset.company,status=card.querySelector('[role=status]'),box=card.querySelector('.verify16'),c=box.querySelector('input'),keep=card.querySelector('[value=keep]')
  if(data.managed){status.textContent='The candidate can confirm this after handoff.';continue}
  card.ontoggle=async()=>{
   if(!card.open||card.dataset.busy||!c.disabled)return
   if(demo){status.textContent='Sign in to review and save notice confirmations.';return}
   card.dataset.busy='1'
   status.textContent='Checking the current version…'
   try{
    const info=await api('notice?board='+encodeURIComponent(board))
    if(!info.version)throw Error()
    if(keep&&data.profile?.notices?.[board]?.version===info.version){status.textContent='Unchanged. Clear the box below and save to remove your confirmation.';return}
    if(keep){keep.disabled=true;keep.closest('label').hidden=true}
    status.textContent=keep?'Updated notice. Review the links before confirming again.':'Read the applicable notices before confirming.'
    c.value=info.version;c.disabled=false;box.hidden=false
   }catch{status.textContent='Version unavailable. You can save other answers. Reopen to retry or confirm on the application.'}
   finally{delete card.dataset.busy}
  }
 }
}
function settings(){
 const p=data.profile||data.managed||{email:data.mailbox?.email||data.identity?.email,...(imported?.id===data.current?{...imported.contact,roles:imported.suggested}:{})};
 const split=p.sponsorNow&&p.sponsorFuture?p.sponsorNow+'-'+p.sponsorFuture:''
 const options=[['no-no','No, neither now nor later'],['no-yes','Only in the future'],['yes-yes','Yes, now and in the future'],['yes-no','Only now']]
 options.push(['combined','Yes, timing not yet specified'])
 if(p.sponsor&&!split)options.push(['previous','Keep prior combined answer ('+yn(p.sponsor)+') · separate answers unknown'])
 const sponsorship='<label>US sponsorship needed?<select name="sponsorChoice" required><option value="">Choose timing…</option>'+options.map(([v,l])=>'<option value="'+v+'" '+(v===(split||'previous')?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'
 const input=(k,l,placeholder='',type='text')=>'<label>'+l+'<input type="'+type+'" name="'+k+'" value="'+esc(p[k])+'" placeholder="'+placeholder+'" '+(['first','last','email'].includes(k)?'required':'')+'></label>';
 const optional=(k,l)=>'<label>'+l+'<select name="'+k+'"><option value="">Leave unanswered</option>'+['yes','no'].map(v=>'<option value="'+v+'" '+(p[k]===v?'selected':'')+'>'+(v==='yes'?'Yes':'No')+'</option>').join('')+'</select></label>'
 const select=(k,l,o)=>'<label>'+l+'<select required name="'+k+'"><option value="">Choose…</option>'+Object.entries(o).map(([key,label])=>'<option value="'+key+'" '+(String(p[k])===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label>';
 return '<section class="panel block"><h2>Application profile</h2><p>US roles only. Use confirmed answers for this applicant. Contact fields are needed for auto-apply. Only an authorized application shares your PDF and required answers.</p><br><form class="setup" id="prefs">'+input('first','First name for applications')+input('last','Last name for applications')+input('phone','US phone for applications','+1 206 555 0123','tel')+input('home','Current location','Seattle, Washington, United States')+input('linkedin','LinkedIn (optional)','https://www.linkedin.com/in/…','url')+input('email','Application email','','email')+'<div class="wide"><b>Target roles · choose up to 4</b><div class="tags">'+roles.map(r=>'<label class="ticks"><input type="checkbox" name="roles" value="'+r+'" '+(p.roles?.includes(r)?'checked':'')+'>'+r+'</label>').join('')+'</div></div>'+input('city','Preferred city (optional)','Any US city')+select('level','Career stage',{intern:'Internship',graduate:'New graduate / early career',experienced:'Experienced'})+'<label>Degree-specific roles (optional)<select name="degree">'+Object.entries({unspecified:'Skip degree-specific titles',school:'High school',bachelor:'Bachelor’s',master:'Master’s',phd:'PhD'}).map(([v,name])=>'<option value="'+v+'" '+(p.degree===v?'selected':'')+'>'+name+'</option>').join('')+'</select></label>'+select('remote','Work arrangement',{any:'Open to remote or office',only:'Remote only',office:'Office / hybrid'})+'<label>Daily shortlist size<select name="daily">'+[1,3,5,10,15,20].map(n=>'<option value="'+n+'" '+(Number(p.daily||5)===n?'selected':'')+'>'+n+' roles</option>').join('')+'</select></label>'+select('work','Authorized to work in the US now?',{yes:'Yes',no:'No'})+sponsorship+optional('locatedUS','Currently located in the US? (optional)')+input('employer','Current or most recent employer (optional)')+input('jobTitle','Current or most recent title (optional)')+
 '<p class="mini wide">For sponsorship, include any required employer immigration filings or registration, including CPT and STEM OPT. A combined answer alone cannot fill separate questions.</p>'+
 '<div class="wide section16" id="savedAnswers"><h3>Reusable answers</h3><p>Optional. Fill these once for matching questions on supported Greenhouse forms. Leave a field blank if it depends on the job.</p></div>'+
 input('preferredFirst','Preferred first name','If requested')+input('postal','Current US ZIP code','e.g. 10001')+
 optional('adult','Are you at least 18 years old?')+input('availability','How soon could you start?','e.g. Two weeks after accepting an offer')+input('portfolio','Public portfolio URL','https://…','url')+optional('relocate','Open to relocation?')+
 input('annualBase','Expected annual base salary · USD','e.g. 80000–90000')+input('annualTotal','Expected annual total compensation · USD','e.g. 95000–105000')+
 '<div class="wide section16"><h3>Education and experience</h3><p>Optional. Use the school and degree you want to report. Leave uncertain answers blank.</p></div>'+
 input('schoolName','University or college')+input('studyField','Field of study')+input('graduation','Graduation month','YYYY-MM','month')+input('gpa','GPA on a 4.0 scale')+input('github','GitHub profile URL','https://github.com/…','url')+input('experienceYears','Completed years of professional experience')+optional('travel','Willing to travel for work?')+optional('hybrid','Open to hybrid work?')+
 optional('nyOffice','Willing to work in a New York City office?')+
 '<label class="ticks"><input type="checkbox" name="includeDataEntry" '+((p.includeDataEntry??!data.profile)?'checked':'')+'>Include data entry, monitoring and quality analyst roles when targeting Data Analyst.</label>'+
 '<label class="ticks wide"><input type="checkbox" name="analystSpecialties" '+(p.analystSpecialties?'checked':'')+'>Allow related analyst titles without requiring a description match. Leave off to use the stricter description option on Overview.</label>'+
 '<label class="wide">Current and previous employers, including internships<textarea name="employers" rows="3" maxlength="1500" placeholder="One employer per line">'+esc(p.employers)+'</textarea></label>'+
 '<label class="ticks wide"><input type="checkbox" name="fullHistory" '+(p.fullHistory?'checked':'')+'>This history is complete, including internships. Answer No to simple past employment questions for other employers.</label>'+
 '<label class="wide">Confirmed never worked here (optional)<textarea name="neverEmployed" rows="2" maxlength="1500" placeholder="One employer per line. Useful if history is incomplete.">'+esc(p.neverEmployed)+'</textarea></label>'+
 '<p class="mini wide">A missing resume entry alone will stay unanswered. Questions about affiliates, prior applications or contracting still need review.</p>'+
 (data.managed?'':privacySetup(p))+
 '<div class="wide section16"><h3>Employer questions & notices</h3><p>Only the candidate can confirm after reading. A changed notice requires a new review.</p></div>'+
 Object.keys(noticeRules).map(board=>employerCard(board,p,input,optional)).join('')+
 '<label class="ticks wide"><input type="checkbox" name="test" '+(p.test?'checked':'')+'>Run one private test submission after enabling search. No employer is contacted.</label><p class="mini wide">The test checks the current PDF and answers and returns a test receipt. Real job matches do not confirm visa eligibility.</p><div class="actions wide"><button class="btn primary">'+(returnApplication?'Save & return to review':'Save preferences')+'</button><span class="mini">Saving pauses search and auto-apply. Restart them in Overview.</span></div></form></section>'+schedule()+'<section class="panel block"><h2>Run history</h2><br>'+(data.log.map(l=>'<div class="entry"><span>'+nice(l.at)+' · '+esc(l.trigger)+'</span><b>'+esc(l.summary)+'</b></div>').join('')||'<p>No searches yet.</p>')+'</section><div class="row"><a href="/privacy">Privacy & data</a>'+(data.managed?btn('Delete candidate draft','discard','danger subtle'):btn('Delete workspace','delete','danger subtle'))+'</div>'
}
let imported,trackerQuery='',trackGroup=''
const fileNow=()=>data.files.find(f=>f.id===data.current)
const records=()=>data.apps.filter(j=>j.channel!=='sandbox')
function quickSetup(edit=false){
 const f=fileNow()
 if(!f||data.managed||data.profile&&!edit)return ''
 const info=imported?.id===f.id?imported:{}
 const suggested=[...new Set([...choices().map(v=>tracks[v.track]).filter(Boolean),...(info.suggested||[])])].slice(0,4)
 const tags=JSON.parse(f.skills),values={email:data.identity?.email,...info.contact,...data.profile}
 const field=(name,label,type='text',required=false)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(values[name])+'" '+(required?'required':'')+'></label>'
 return '<section class="panel block start"><small>SEARCH PREFERENCES</small><h2>Review your search</h2><p>'+esc(f.filename)+' · '+(tags.length?esc(tags.join(' · ')):'No skills detected. Try a text PDF or choose roles below.')+'</p><p>Check the suggested fields before saving. Add work authorization and sponsorship later if you need cloud submission.</p><form id="start" class="setup">'+
 field('first','First name','text',true)+field('last','Last name','text',true)+field('email','Application email','email',true)+field('phone','US phone (optional)','tel')+field('linkedin','LinkedIn (optional)','url')+field('github','GitHub (optional)','url')+
 '<details class="wide cvExtra"><summary>'+t('辅助填表资料（选填）','Autofill details (optional)')+'</summary><p>'+t('填写一次，之后可在支持的招聘网站逐项确认。工作许可、签证和隐私声明由你本人决定。','Review saved fields before filling. Answer authorization, sponsorship and consent questions yourself.')+'</p><div class="setup">'+field('home','Current location')+field('postal','Current US ZIP code')+field('schoolName','University or college')+field('studyField','Field of study')+field('graduation','Graduation month','month')+field('portfolio','Public portfolio URL','url')+field('employer','Current or most recent employer (optional)')+field('jobTitle','Current or most recent title (optional)')+'</div></details>'+
 '<div class="wide"><b>Choose up to four roles</b><div class="tags">'+roles.map(role=>'<label class="ticks"><input type="checkbox" name="roles" value="'+role+'" '+((values.roles||suggested)?.includes(role)?'checked':'')+'>'+role+'</label>').join('')+'</div></div>'+
 '<label>Career stage<select name="level" required><option value="">Choose a stage</option><option value="intern">Internship</option><option value="graduate">New graduate / early career</option><option value="experienced">Experienced</option></select></label><label>Where can you work?<select name="remote"><option value="any">Remote or in person</option><option value="only">Remote only</option><option value="office">Office or hybrid</option></select></label>'+
 field('city','Preferred city (optional)')+'<label>Daily shortlist<select name="daily"><option>3</option><option>5</option><option>10</option><option>20</option></select></label><label class="ticks wide"><input type="checkbox" name="schedule" checked>Automatically save new matches for review each day. No applications will be sent.</label><div class="actions wide"><button class="btn primary">Find my matches →</button>'+btn('Add another resume','Resumes','textlink')+btn('Full profile','full-profile','textlink')+'</div></form></section>'
}
function trackerStats(){
 const rows=records()
 return '<div class="stats panel pipeline">'+[['saved','Saved'],['applied','Applied'],['interview','Interviews'],['offer','Offers']].map(([id,title])=>'<button class="stat" data-do="track" data-id="'+id+'">'+title+'<strong>'+rows.filter(j=>phase(j)===id).length+'</strong></button>').join('')+'</div>'
}
function matchesPanel(){
 const ready=data.profile&&data.current
 if(!ready)return '<section class="panel block start"><small>GET STARTED</small><h2>'+(data.current?'Choose your target roles':'Find jobs with your resume')+'</h2><p>Choose a PDF and check the suggested details. You can search, save jobs and track progress without connecting Gmail.</p><div class="actions">'+btn(data.current?'Set preferences':'Upload resume →',data.current?'Settings':'Resumes','btn primary')+btn('Fresh data jobs →','fresh-list','textlink')+'</div></section>'
 const pool=ordered([...data.recs,...(data.previous||[])].filter(j=>!j.explore&&!j.caution&&eligible(j)))
 const seen=new Set(),unique=pool.filter(j=>!seen.has(j.company)&&seen.add(j.company))
 const picks=unique.slice(0,3)
 for(const j of pool){if(picks.length===3)break;if(!picks.includes(j))picks.push(j)}
 const dueCount=records().filter(j=>due(j)).length
 return (dueCount?'<div class="notice row"><b>'+t('有 '+dueCount+' 个岗位待跟进',dueCount+' follow-ups due')+'</b>'+btn('Review →','track','textlink','due')+'</div>':'')+
 '<section class="panel block opportunities"><div class="row"><h2>Top matches this week</h2>'+btn('All matches →','Jobs','textlink')+'</div><p class="mini">'+t('近 24 小时 '+pool.filter(j=>postAge(j)==='day').length+' 个 · 近 7 天 '+pool.length+' 个 · 已启用 '+choices().length+' 份简历',pool.filter(j=>postAge(j)==='day').length+' in 24h · '+pool.length+' in 7 days · '+choices().length+' active resumes')+'</p>'+
 (picks.length?'<div class="list">'+picks.map(j=>item(j,true,true)).join('')+'</div>':'<p>'+t('近 7 天暂无发布日期明确的新匹配，去岗位页查看更多。','No recent verified matches yet. Browse all jobs for more.')+'</p>')+'</section>'
}
function visibleRecords(){
 const q=trackerQuery.trim().toLowerCase()
 return data.apps.filter(j=>(!filter||recordState(j)===filter)&&(!trackGroup||j.channel!=='sandbox'&&(trackGroup==='due'?due(j):phase(j)===trackGroup))&&[j.company,j.title,j.location,j.note].join(' ').toLowerCase().includes(q))
  .sort((a,b)=>Number(due(b))-Number(due(a))||(a.followUp||'z').localeCompare(b.followUp||'z')||b.created-a.created)
}
function updateList(){
 const rows=visibleRecords()
 $('tracked').innerHTML=rows.map(j=>item(j)).join('')||empty('No matching records','Try another filter or save a job.','Jobs','Browse jobs')
 $('results-count').textContent=t(rows.length+' 条记录',rows.length+' records')
}
function applications(){
 return trackerStats()+'<section class="panel block tracker"><div class="row"><h2>Application tracker</h2><div class="actions">'+btn('Export CSV','csv')+(data.managed?'':btn('+ Add job','external','btn primary'))+'</div></div><div class="trackbar"><input type="search" id="tracker-query" aria-label="Search records" placeholder="Search jobs, companies or notes" value="'+esc(trackerQuery)+'"><select aria-label="Filter applications" id="filter"><option value="">All statuses</option>'+Object.entries(names).map(([k,v])=>'<option value="'+k+'" '+(filter===k?'selected':'')+'>'+v+'</option>').join('')+'</select>'+btn('Due · '+records().filter(j=>due(j)).length,'track',trackGroup==='due'?'btn primary':'btn','due')+'</div><div class="row"><span class="mini" id="results-count"></span>'+(trackGroup?btn('Clear '+esc(trackGroup)+' filter ×','track','textlink',''):'')+'</div><div class="list" id="tracked"></div></section>'+noticeInbox()+'<details class="fold"><summary>Weekly report &amp; export</summary>'+weekly()+'</details>'
}
function notesPanel(j){
 if(data.managed||j.channel==='sandbox')return ''
 return '<details class="noteBox" '+(j.followUp||j.note?'open':'')+'><summary>Notes &amp; follow-up</summary><form id="notes"><label>Next follow-up<input type="date" name="followUp" min="2000-01-01" max="2099-12-31" value="'+esc(j.followUp)+'"></label><label>Private note<textarea name="note" maxlength="1500" rows="3" placeholder="Recruiter, next step or interview prep">'+esc(j.note)+'</textarea></label><button class="btn">Save note &amp; date</button><span class="mini">Due dates appear on your desk. No email is sent.</span><span role="alert"></span></form></details>'
}
function externalForm(){
 if(!data.current){page='Resumes';render();return notify('Select the resume to link to this record first.')}
 modal.innerHTML='<div class="row"><h2>Add an outside job</h2>'+btn('Close ×','close','textlink')+'</div><form id="external"><label>'+t('实际使用的简历','Resume used')+'<select name="pdf">'+data.files.map(f=>'<option value="'+esc(f.id)+'" '+(f.id===data.current?'selected':'')+'>'+esc(f.filename)+'</option>').join('')+'</select></label><label>Company<input name="company" required maxlength="120"></label><label>Job title<input name="title" required maxlength="180"></label><label>Location<input name="location" maxlength="150"></label><label>Public job link (optional)<input name="url" type="url" pattern="https://.+" placeholder="https://" maxlength="1200"></label><label>Stage<select name="status"><option value="review">Saved</option><option value="reported">Already applied</option><option value="interview">Interview</option></select></label><button class="btn primary">Add to tracker</button><span role="alert"></span></form>'
 modal.showModal()
 $('external').onsubmit=e=>saveRecord(e)
}
async function saveRecord(e,j){
 e.preventDefault()
 const form=e.currentTarget,values=Object.fromEntries(new FormData(form)),button=e.submitter
 button.disabled=true
 try{
  if(j){
   if(demo)Object.assign(j,values)
   else await api('note',{...values,id:j.id,version:j.noteVersion||0})
  }else{
   if(demo){
    if(data.apps.some(x=>x.company.toLowerCase()===values.company.toLowerCase()&&x.title.toLowerCase()===values.title.toLowerCase()))throw Error('This role is already in the tracker.')
    data.apps.unshift({...values,url:'',channel:'manual',id:crypto.randomUUID(),created:Date.now(),updated:Date.now(),pdf:values.pdf||data.current})
   }else await api('external',{...values,revision:data.revision})
   filter=trackGroup=trackerQuery=''
  }
  modal.close();await load();notify(demo?'Sample updated for this session.':'Tracker updated.')
 }catch(err){form.querySelector('[role=alert]').textContent=err.message;button.disabled=false}
}
async function checkSkills(j,f,button){
 let target=$('fit-result')
 button.disabled=true;target.textContent='Checking the job description…'
 try{
  const doc=demo?{text:j.skillTags?JSON.parse(j.skillTags).join(', '):'SQL, Python, A/B testing and Tableau',flags:[]}:await api('analyze',{job:j.job||j.id})
  if(!target.isConnected)return
  if(!j.status){
   Object.assign(j,chooseVersion({...j,skillTags:JSON.stringify(extractSkills(doc.text))},choices(),data.current))
   details(j,true)
   f=fileFor(j)
   target=$('fit-result')
  }
  const {shared,other}=compareSkills(JSON.parse(f.skills),extractSkills(doc.text))
  target.innerHTML='<b>In both</b> · '+esc(shared.join(', ')||'No common tags')+'<br><b>Only detected in the listing</b> · '+esc(other.join(', ')||'None')+'<p>'+esc((doc.flags||[]).join(' · '))+'</p><p class="mini">Keyword comparison only. Verify each requirement on the employer site.</p>'
 }catch{target.textContent='Description unavailable. Check the employer page for current requirements.'}
 finally{button.disabled=false}
}
let historyMode=false
let jobScope='new-list',filters={},pageSize=24
function jobs(){
 const boards=Object.keys(sources)
 const sync=data.meta['boards-at']
 const fresh=sync>Date.now()-3600000?data.meta['boards-count']:null
 const tabs=[['fresh-list','Fresh data jobs'],['new-list','For you'],['all-list','All new jobs'],['seen-list','Previously viewed']]
 const select=(name,label,choices)=>'<select name="'+name+'" aria-label="'+label+'">'+choices.map(([value,title])=>'<option value="'+esc(value)+'" '+(value===filters[name]?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select>'
 const toggle=(name,label)=>'<label><input type="checkbox" name="'+name+'" '+(filters[name]?'checked':'')+'>'+label+'</label>'
 const coverage=demo?t('示例岗位','Sample results'):t('已接入 '+boards.length.toLocaleString()+' 个招聘源',boards.length.toLocaleString()+' job boards')
 return '<section class="panel block discovery"><div class="row"><h2>Find openings</h2><span class="mini">'+esc(coverage)+' · <a href="/sources.txt" target="_blank" rel="noopener">Sources</a></span></div>'+
  '<div class="actions job-tabs">'+tabs.map(([id,label])=>btn(label,id,id===jobScope?'btn primary':'btn')).join('')+'</div>'+
  (jobScope==='fresh-list'?'<div class="actions job-tabs">'+[['1','Past 24 hours'],['calendar','Today &amp; yesterday'],['7','Past 7 days'],['30','Past 30 days'],['found','Newly found · undated']].map(([k,label])=>btn(label,'fresh-window',filters.days===k?'btn primary':'btn',k)).join('')+'</div><p class="mini">Includes previously viewed roles and employer sites. Workday dates have no exact time. Today and yesterday use UTC. First seen refers to discovery, not publication.</p>':'')+
  '<form id="job-search" role="search"><div class="job-query">'+
  '<input name="query" type="search" aria-label="Job title or company" placeholder="Job title or company, e.g. Product Analyst" value="'+esc(filters.query)+'">'+
  '<input name="location" type="search" aria-label="Location" placeholder="City or state" value="'+esc(filters.location)+'"></div>'+
  '<div class="job-options">'+select('role','Job family',[['','All job families'],...roles.map(r=>[r,r])])+
  select('days','Date posted',[['','Any posting date'],['unknown',t('发布时间未知','Posting date unknown')],['1','Past 24 hours'],['calendar','Today & yesterday'],['found','Undated · found in 24h'],['3','Past 3 days'],['7','Past week'],['30','Past 30 days']])+
  select('level','Level in title',[['','All levels'],['intern','Internship'],['entry','Early career'],['senior','Senior & lead'],['other','Level unspecified']])+
  select('order','Sort by',[[ '',historyMode?'Recently viewed':'Company mix'],['opportunity','Freshness & fit'],['newest','Newest first'],['fit','Best fit']])+'</div>'+
  '<div class="actions job-toggles">'+toggle('oneCompany',t('每家公司只看一条','One per company'))+toggle('noSenior','Hide senior titles')+toggle('remote','Remote')+toggle('duties','Analyst duties in description')+toggle('focus','Smaller job boards · ≤50 openings')+btn('Clear filters','clear-search','textlink')+'</div></form>'+
  '<div id="job-summary" class="mini" aria-live="polite"></div><div class="list" id="job-results"></div><div id="job-next"></div></section>'
}
function showResults(){
 const pool=jobScope==='fresh-list'?recentPool():historyMode?data.previous||[]:jobScope==='all-list'?data.recs:data.recs.filter(j=>!j.explore)
 const {matches,alternatives}=jobScope==='fresh-list'?freshResults(pool,filters):
  {matches:searchJobs(pool,{...filters,order:filters.order||(historyMode?'viewed':'')}),alternatives:[]}
 const base=alternatives.length?alternatives:matches
 const mixed=!filters.order&&!historyMode?companyMix(base):base
 const seenCompanies=new Set()
 const rows=filters.oneCompany?mixed.filter(j=>!seenCompanies.has(j.company)&&seenCompanies.add(j.company)):mixed
 const displayed=rows.slice(0,pageSize)
 const companies=new Set(rows.map(j=>j.company))
 const note=alternatives.length?'No explicit entry-level titles. Related roles with level unspecified in the title · check experience requirements. ':''
 $('job-summary').textContent=zh?(alternatives.length?'暂无明确标注应届的岗位，以下岗位未注明级别，请核对经验要求。':'')+companies.size+' 家公司 · '+rows.length+' 个岗位 · 当前显示 '+displayed.length+' 个':note+rows.length+' openings at '+companies.size+' companies · '+displayed.length+' shown · '+rows.filter(j=>j.evidence).length+' with analyst duties in the description'
 let blank=empty('No matches with these filters','Try another title or location.','clear-search','Clear filters')
 if(jobScope==='new-list'&&(!data.profile||!data.current))blank=empty('Finish setting up','Upload a PDF and save your preferences to see jobs.',data.current?'Settings':'Resumes',data.current?'Edit preferences':'Upload resume')
 else if(jobScope==='new-list')blank=empty('No new matches here','Browse other roles and locations with your current filters.','all-list','Search all openings')
 else if(!pool.length)blank=historyMode?empty('Nothing viewed yet','Openings you view will appear here.'):empty('No unseen jobs','Check roles you’ve viewed or saved.','seen-list','Previously viewed')
 $('job-results').innerHTML=displayed.map(j=>item(alternatives.length?{...j,reason:'Level unspecified in title · '+(j.reason||'Review requirements')}:j,true)).join('')||blank
 $('job-next').innerHTML=rows.length>pageSize?btn(t('查看更多','Show '+Math.min(24,rows.length-pageSize)+' more'),'more-jobs','btn'):''
}
function bindSearch(){
 const form=$('job-search')
 if(!form)return
 form.onsubmit=e=>e.preventDefault()
 form.oninput=()=>{
  filters=Object.fromEntries(new FormData(form))
  for(const b of document.querySelectorAll('[data-do="fresh-window"]'))b.classList.toggle('primary',b.dataset.id===filters.days)
  pageSize=24
  showResults()
 }
 showResults()
}
const screens={Overview:overview,Jobs:jobs,Applications:applications,Resumes:resumes,Settings:settings};
function candidateBanner(){
 const c=data.managed
 if(!c){
  const h=data.incoming
  if(!h)return ''
  return '<section class="panel block managed"><h2>Accept your draft</h2><p>'+esc(h.first+' '+h.last)+' · '+esc(h.email)+' · Expires '+nice(h.expires)+'</p><p>Only accept if you recognize this draft. Your empty desk will receive the saved profile, resume and history. Operator access ends. Review everything before connecting Gmail and enabling applications.</p>'+btn('Accept and take ownership','take-draft','btn primary')+'</section>'
 }
 return '<section class="panel block managed"><div class="row"><div><span class="pill">Managed draft</span><h2>'+esc(c.first+' '+c.last)+'</h2><p>'+esc(c.email)+' · Permission recorded '+nice(c.authorized)+'</p></div><a class="btn" href="/desk">My desk</a></div><p>Prepare answers, search and track jobs. Live submission and Gmail stay off until the candidate takes over and opts in.</p><div class="actions">'+(c.expires>Date.now()?'':btn('Sign in as candidate','candidate-login','btn'))+btn(c.expires>Date.now()?'Replace handoff code':'Create handoff code','issue','textlink')+(c.expires>Date.now()?btn('Revoke code · expires '+nice(c.expires),'revoke-code','textlink'):'')+'</div></section>'
}
async function showPeople(){
 const rows=await api('candidates')
 modal.innerHTML='<div class="row"><h2>Candidates</h2>'+btn('Close ×','close','textlink')+'</div><p>Each draft has its own resumes, answers, search and history. No inbox access or employer submissions.</p>'+
 rows.map(c=>'<a class="entry" href="/desk?candidate='+c.uid+'"><strong>'+esc(c.first+' '+c.last)+'</strong><span>'+esc(c.email)+' →</span></a>').join('')+
 '<form id="newCandidate" class="setup"><h3 class="wide">Prepare a draft</h3><label>First name<input required name="first" maxlength="55"></label><label>Last name<input required name="last" maxlength="55"></label><label class="wide">Candidate’s Google email<input type="email" required name="email" maxlength="180"></label><label class="ticks wide"><input type="checkbox" required name="authorized">I have permission to store this person’s data and manage their job search.</label><button class="btn primary wide">Create private draft</button><p class="wide" role="alert"></p></form>'+
 (data.identity?'<details><summary>Accept a draft as a candidate</summary><form id="acceptDraft" class="setup"><p class="wide">Only use a code from a trusted operator for '+esc(data.identity.email)+'. This requires an empty personal desk. The operator loses access. Check your imported profile, PDF and history before connecting Gmail or enabling applications.</p><label class="wide">One-time code<input required name="code" autocomplete="off"></label><button class="btn primary wide">Accept and take ownership</button><p class="wide" role="alert"></p></form></details>':'')
 modal.showModal()
 for(const id of ['newCandidate','acceptDraft'])if($(id))$(id).onsubmit=async e=>{
  e.preventDefault();const form=e.target,fd=new FormData(form);e.submitter.disabled=true
  try{
   if(id==='newCandidate'){
    const res=await api('candidates',{...Object.fromEntries(fd),authorized:fd.has('authorized')})
    location.assign('/desk?candidate='+res.uid)
   }else{
    await api('claim',{code:fd.get('code'),accept:true})
    location.replace('/desk')
   }
  }catch(err){form.querySelector('[role=alert]').textContent=err.message;e.submitter.disabled=false}
 }
}
function historyImport(){
 return '<details class="panel block"><summary>Import prior job records</summary><p>Choose a JSON array with job, title, location, status and at (UTC milliseconds). Use board:ID and reported, review or closed. Up to 20 rows for the selected PDF. Pause search first. Importing excludes these roles from new matches and never counts as a verified submission.</p><form id="priorJobs" class="setup"><label class="wide">History file<input type="file" required accept=".json" name="file"></label><button class="btn">Import history</button></form></details>'
}
function bindCandidate(){
 const form=$('priorJobs')
 if(form)form.onsubmit=async e=>{
  e.preventDefault();e.submitter.disabled=true
  try{
   const file=new FormData(form).get('file')
   if(file.size>11500)throw Error('Use a JSON file under 11 KB.')
   const rows=JSON.parse(await file.text())
   if(!Array.isArray(rows)||!confirm('Import '+rows.length+' records for '+data.profile?.email+' using the current PDF?'))return
   const result=await api('history',{rows,revision:data.revision})
   page='Applications';await load();notify(result.added+' new records imported. No applications sent.')
  }catch(err){notify(err.message)}finally{e.submitter.disabled=false}
 }
}
function render(){
 app.innerHTML='<div class="shell"><aside class="rail">'+logo+'<nav>'+Object.keys(screens).map(s=>btn(icon(s)+s,s,s===page?'on':'')).join('')+'</nav><div class="bottom"><a href="/AutoApplyDesk-Source.zip" download>Open source</a><a href="/privacy">Data & privacy</a>'+btn(icon('Exit')+(demo?'Exit demo':'Sign out'),'exit','')+'</div></aside><main class="desk"><div class="row top"><div><h1>'+page+'</h1><p>'+(page==='Overview'?t('看新岗位，选简历，跟进投递。','Your job search at a glance.'):'AutoApplyDesk · '+t('免费开源','Free · Open source'))+'</p></div><div class="actions">'+(!demo&&!draft&&page==='Settings'?btn('Candidates','people'):'')+(page==='Overview'?btn('Browse jobs →','Jobs','btn primary'):'')+switcher()+'</div></div><div class="stack">'+(demo?'<div class="notice row"><b>Interactive demo · Sample jobs only</b>'+btn('Try your PDF →','Resumes','textlink')+'</div>':'')+candidateBanner()+(page==='Search'?quickSetup(true):page==='Settings'&&data.profile?.searchOnly&&!returnApplication&&!answerLink?quickSetup(true)+'<details class="fold"><summary>'+t('完整申请资料与高级设置','Full profile & advanced settings')+'</summary>'+settings()+'</details>':screens[page]())+(page==='Settings'&&!demo?inbox()+historyImport()+services():'')+'</div></main></div>';
 bindCandidate();bindAnswers();bindNoticeInbox();bindControls();bindSearch();
 if($('filter')){
  $('filter').onchange=e=>{filter=e.target.value;trackGroup='';render()}
  $('tracker-query').oninput=e=>{trackerQuery=e.target.value;updateList()}
  updateList()
 }
 if($('start')){
  $('start').onsubmit=saveForm
  if(data.profile?.searchOnly){
   const missing=choices().map(f=>tracks[f.track]).filter(r=>r&&!data.profile.roles.includes(r))
   if(missing.length)$('start').insertAdjacentHTML('afterbegin','<p class="notice wide">'+t('新简历方向尚未加入求职偏好。如需搜索，请在下方勾选并保存。','Select the new target roles below and save to include them in searches.')+' '+missing.map(roleName).join(' · ')+'</p>')
   for(const k of ['daily','level','remote'])$('start').elements[k].value=data.profile[k]
   $('start').elements.schedule.checked=data.enabled
  }
 }
 if($('prefs'))$('prefs').onsubmit=saveForm
 for(const form of app.querySelectorAll('[data-upload]')){
  form.onsubmit=saveForm
  form.elements.file.onchange=()=>{form.querySelector('.slotFile').textContent=form.elements.file.files[0]?.name||''}
 }
 for(const sel of app.querySelectorAll('[data-assign]'))sel.onchange=async()=>{
  if(!sel.value)return
  if(!confirm(t('将此文件设为该方向的默认版本？原文件会保留。完整资料账户会暂停自动投递和搜索。','Assign this version? Older files stay saved. Full-profile automation and search pause.'))){sel.value='';return}
  try{await api('resume-track',{id:sel.dataset.assign,track:sel.value,revision:data.revision});await load()}catch(e){sel.value='';notify(e.message)}
 }
 localize(app)
}
window.addEventListener('desk-language',()=>{
 if(!data){if($('login')){const key=$('login').elements.key.value;signIn().then(()=>{$('login').elements.key.value=key}).catch(e=>notify(e.message))}return}
 const fields=[...app.querySelectorAll('form [name]')]
 const opened=[...app.querySelectorAll('details')].map(e=>e.open)
 render()
 const next=[...app.querySelectorAll('form [name]')]
 fields.forEach((old,i)=>{
  const el=next[i]
  if(!el||el.name!==old.name||el.type!==old.type)return
  if(el.type==='file'){if(old.files.length){el.files=old.files;el.onchange?.()}}
  else if(el.type==='checkbox'||el.type==='radio')el.checked=old.checked
  else el.value=old.value
 })
 app.querySelectorAll('details').forEach((e,i)=>e.open=!!opened[i])
})
let loadSequence=0;async function load(expected){const n=++loadSequence,next=demo?(data||sample()):await api(page==='Jobs'?'desk?browse=1':'desk');if(n!==loadSequence||expected&&page!==expected)return;if(data?.context&&data.context!==next.context){location.reload();return}data=next;render()}
function pathToForm(j){
 const k=(j.job||j.id).split(':')[0]
 if(!Object.hasOwn(sources,k)||!j.url)return j.url
 const kind=provider(k)
 return j.url+(kind==='ashby'?'/application':kind==='lever'?'/apply':'')
}
function assisted(j){
 const k=(j.job||j.id).split(':')[0],p=data.profile
 if(demo)return '<details class="noteBox" id="demo-fill"><summary>Try autofill on a sample form</summary><p>Only the fictional sample profile is used. Edit a field first to see it preserved.</p><label>First name<input name="first"></label><label>Last name<input name="last"></label><label>Email<input type="email" name="email"></label><label>Phone<input type="tel" name="phone"></label><label class="ticks"><input type="checkbox">I agree to the sample terms</label>'+btn('Fill blank fields','try-fill','btn')+'</details>'
 if(!p||!Object.hasOwn(sources,k)||j.channel==='sandbox')return ''
 const v=provider(k),label={workday:'Workday',smartrecruiters:'SmartRecruiters',ashby:'Ashby',lever:'Lever',greenhouse:'Greenhouse'}[v]
 if(!label)return ''
 const route=t('请在雇主网站核对并提交','Review and submit on the employer site')
 const copy=[['Full name',p.name],['Email',p.email],['Phone',p.phone],['Location',p.home],['LinkedIn',p.linkedin],['University',p.schoolName],['Major',p.studyField],['Years of experience',p.experienceYears],['GitHub',p.github],...reusable(p)].filter(x=>x[1])
 const {first,last,name,phone,email,postal,home,linkedin,github,portfolio,schoolName,studyField,jobTitle,employer}=p
 const packet={version:2,lang:zh?'zh':'en',resume:fileFor(j)?.filename,url:j.url,title:j.title,company:j.company,contact:{first,last,name,phone,email,postal,city:home?.includes(',')?home.split(',')[0].trim():'',linkedin,github,portfolio,schoolName,studyField,jobTitle,employer}}
 const compatible=/^https:\/\/(?:[\w-]+\.wd\d+\.myworkdayjobs\.com|job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.ashbyhq\.com|jobs\.lever\.co)\//i.test(j.url||'')
 const helper=compatible&&!demo&&!data.managed&&first&&email?'<details data-transfer="'+esc(JSON.stringify(packet))+'"><summary>Autofill with Chrome</summary><p class="mini">First time? <a class="textlink" href="/Workday-Helper.zip" download>Download the helper</a>, unzip it and choose Load unpacked in Chrome Extensions with Developer mode on.</p><p>1. Open the extension here and confirm this job.<br>2. Open Employer form and click the extension again.<br>3. Review the suggested fields, fill and attach your resume.</p><label class="ticks"><input type="checkbox">Include links, education and latest employer</label><p class="mini">Contact details stay in extension session memory. Access expires after 15 minutes. Click Clear after use. Employers may save edits immediately.</p></details>':''
 return '<div class="handoff15">'+helper+'<b>'+label+' · '+esc(route)+'</b><p class="mini">Review the employer’s questions. Use the saved resume below. Mark a submission only after seeing confirmation.</p><details '+(onHold(j)||j.detail?.startsWith('Saved for manual review.')?'open':'')+'><summary>Copy saved answers</summary>'+copy.map(([l,x])=>'<div class="answer"><label>'+esc(l)+'<input readonly value="'+esc(x)+'"></label>'+btn('Copy','copy-field','textlink')+'</div>').join('')+'</details></div>'
}
function details(j,isJob){
 if(!j)return
 const f=fileFor(j)
 const compare=f&&j.channel!=='manual'&&j.channel!=='sandbox'&&(isJob||j.status==='review')
 const progress=!isJob&&['reported','submitted','confirmed','interview'].includes(j.status)?btn('Offer','offer','btn',j.id)+btn('Rejected','rejected','textlink',j.id):!isJob&&['offer','rejected'].includes(j.status)?btn('Back to interview','interview','textlink',j.id):''
 modal.innerHTML='<div class="row"><b>'+esc(j.company)+'</b>'+btn('Close ×','close','textlink')+'</div><br><h2>'+esc(j.title)+'</h2><p>'+esc(j.location)+'</p>'+(j.channel==='sandbox'||j.channel==='manual'?'':'<p class="mini">'+esc(postLabel(j,zh))+'</p>')+'<p>'+(isJob?esc(jobReason(j)):tag(j))+'</p><p>'+esc(j.status==='review'?rowReason(j):j.detail||'Review the original requirements before applying.')+'</p>'+(isJob?comparison(j):'')+(compare?'<div class="fitCheck"><button id="skillCheck" class="textlink">Compare resume with job description →</button><div id="fit-result" aria-live="polite"></div></div>':'')+(!isJob?notesPanel(j):'')+(j.channel!=='manual'&&(isJob||j.status==='review')?assisted(j)+(f&&!String(f.id).startsWith('preview')?btn('Resume & cover letter','tailor','btn',j.job||j.id):''):'')+(j.receipt?'<p><b>'+esc(j.receipt)+'</b></p>':'')+'<div class="sep"></div><div class="row"><span class="break">'+esc(f?.filename||(isJob?'No resume selected':'Resume deleted'))+'</span>'+(f?fileLink(f):'')+'</div><div class="actions">'+(j.url&&(j.status==='review'||isJob)&&!['uncertain','sending','submitted','confirmed','reported','queued','filling'].includes(j.status)&&!j.receiptAt&&!['uncertain','submitted','sending'].includes(j.stage)?'<a class="btn primary" target="_blank" rel="noopener noreferrer" href="'+esc(pathToForm(j))+'">Employer form ↗</a>':'')+(isJob?(data.current&&data.profile?btn('Save for review','save','btn',j.id):'<span class=mini>Add a resume and preferences to save jobs.</span>')+btn('Skip job','skip','textlink subtle',j.id):j.status==='review'?(demo||j.channel==='manual'||data.profile?.searchOnly?'':data.profile?.filters?.excluded?.includes(j.company)?'<span class="pill gray">Excluded</span>':j.pdf!==data.current?(data.current?btn('Use current resume','swap','btn',j.id):'<span class="mini">Add a resume in Resumes first.</span>'):supported.includes(j.company)?btn('Review form','prepare','btn primary',j.id):'<span class="mini">Complete the application on the employer site.</span>')+btn('I submitted this','reported','btn',j.id):['reported','submitted','confirmed'].includes(j.status)?btn('Mark interview','interview','btn',j.id):'')+(!isJob&&j.channel!=='sandbox'&&!['queued','sending','filling','closed'].includes(j.status)?btn('Archive','closed','textlink',j.id):'')+progress+'</div>'
 if(!isJob&&j.status==='review'&&choices().length>1&&!j.stage&&!j.receiptAt){
  const label=document.createElement('label')
  label.innerHTML=t('更换本岗位的简历','Change resume for this job')+'<select id="swap-file"><option value="">'+t('选择其他版本…','Select another version…')+'</option>'+choices().filter(o=>o.id!==j.pdf).map(o=>'<option value="'+esc(o.id)+'">'+esc(o.filename)+'</option>').join('')+'</select>'
  modal.querySelector('.sep').before(label)
  label.querySelector('select').onchange=async e=>{
   const pdf=e.target.value
   if(!pdf)return
   try{
    if(demo)j.pdf=pdf
    else await api('swap',{id:j.id,pdf,revision:data.revision})
    modal.close();await load();notify(t('已更换这条记录的简历，未提交申请。','Resume changed for this job. No application sent.'))
   }catch(err){notify(err.message)}
  }
 }
 if(compare)$('skillCheck').onclick=e=>checkSkills(j,f,e.currentTarget)
 if($('notes'))$('notes').onsubmit=e=>saveRecord(e,j)
 if(!modal.open)modal.showModal();modal.scrollTop=0
}
async function tailorResume(id){
 const row=data.apps.find(x=>x.job===id||demo&&x.id===id)||data.recs.concat(data.previous||[]).find(x=>x.id===id)
 if(!row||!modal.open)return
 const pdf=row.pdf||data.current
 modal.innerHTML='<div class="row"><h2>Resume &amp; cover letter</h2>'+btn('Close ×','close','textlink')+'</div><p>'+esc(row.company+' · '+row.title)+'</p><p>Review extracted text, dates and bullet boundaries. Combine wrapped lines before sorting. Only neighboring bullets move. The original PDF and automatic submissions stay unchanged.</p><div class="setup"><label class="wide">Job description<textarea id="jd20" rows="5"></textarea></label><label class="wide">Resume text<textarea rows="7" id="source20"></textarea></label><p class="wide mini" id="error20">Loading the original posting and PDF…</p><button class="btn" id="sort20">Prioritize relevant bullets</button><p class="wide" id="evidence20"></p><label class="wide">Editable draft<textarea rows="10" id="draft20"></textarea></label><button class="btn primary wide" id="print20">Save resume PDF</button><h3 class="wide">Cover letter</h3><p class="wide mini">Runs locally. The letter uses matching resume bullets verbatim. Review the text before sharing. Drafts do not change automatic submissions.</p><button class="btn wide" id="generate21">Draft from current text</button><label class="wide">Editable cover letter<textarea id="letter21" rows="10"></textarea></label><button class="btn" id="print21">Save letter PDF</button><button class="btn" id="save21">Download letter text</button></div>'
 const original=$('source20')
 const [doc,lines]=await Promise.allSettled(demo?[{text:'Analyze product experiments in SQL and Python. Build dashboards and report on customer retention.',flags:['Example only · No personal data is used.']},['Alex Chen','Experience','Example Labs · Data Analyst','• Prepared monthly reporting documentation for managers.','• Built SQL dashboards to compare customer retention across cohorts.','• Analyzed product experiments in Python with the growth team.']]:[api('analyze',{job:id}),readResume(scopedAPI+'pdf/'+pdf)])
 if(!original.isConnected)return
 $('error20').textContent=[doc.reason?.message,lines.reason?.message,...(doc.value?.flags||[])].filter(Boolean).join(' ')
 if(doc.value&&!$('jd20').value)$('jd20').value=doc.value.text
 if(lines.value&&!original.value)original.value=lines.value.join('\n')
 const generate=()=>{
  const letter=coverLetter(row,$('draft20').value.split('\n'),$('jd20').value,data.profile)
  if(!letter){$('evidence20').textContent='Add a job description and relevant resume bullets to generate a letter.';return}
  $('letter21').value=letter
 }
 $('generate21').onclick=generate
 $('sort20').onclick=()=>{showDraft(modal,original.value.split('\n'),$('jd20').value);if(!$('letter21').value)generate()}
 $('print21').onclick=()=>{const text=$('letter21').value;if(text.trim()){modal.close();printDraft(text,true)}}
 $('save21').onclick=()=>{const text=$('letter21').value;if(!text.trim())return;const a=document.createElement('a');a.download='Cover-letter.txt';a.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
 if(original.value)$('sort20').click()
 $('print20').onclick=()=>{const text=$('draft20').value;if(text.trim()){modal.close();printDraft(text)}}
}
function download(){
 const rows=[['Company','Role','Location','Status','Source','Resume','Job URL','Posted (UTC bound or Workday calendar day)','Added (UTC)','Updated (UTC)','Receipt','Site confirmed','Email confirmed (UTC)','Held after check','Dispatch stage','Mode','Email outcome','Outcome (UTC)','Reason','Follow-up date','Notes'],...visibleRecords().map(a=>[a.company,a.title,a.location,names[recordState(a)],a.channel,data.files.find(f=>f.id===a.pdf)?.filename||'Resume deleted',a.url,workdayListing(a)?calendarDate(a):a.published?new Date(a.published).toISOString():'',new Date(a.created).toISOString(),new Date(a.updated).toISOString(),a.receipt,a.stage==='submitted'||a.status==='submitted'?'Yes':'',a.receiptAt?new Date(a.receiptAt).toISOString():'',onHold(a)?'Yes':'',a.stage,a.mode,a.outcome,a.outcomeAt?new Date(a.outcomeAt).toISOString():'',rowReason(a),a.followUp,a.note])];
 const href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(x=>{let v=String(x||'');return '"'+(/^\s*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"'}).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=href;a.download=demo?'Sample-applications.csv':'AutoApplyDesk-applications.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),5000)
}
async function saveForm(e){
 e.preventDefault();if(demo&&!e.target.dataset.upload)return notify('Sign in to save personal information.');
 const form=e.target,b=e.submitter,fd=new FormData(form);b.disabled=true;
 try{
  if(form.id==='start'){
   const roles=fd.getAll('roles')
   if(!roles.length||roles.length>4)throw Error('Select one to four target roles.')
   await api('profile',{...Object.fromEntries(fd),roles,searchOnly:true,revision:data.revision,schedule:fd.has('schedule'),name:[fd.get('first'),fd.get('last')].join(' ').trim()})
   imported=null;page='Overview';notify('Search preferences saved. No applications sent.')
  }else if(form.id==='prefs'){
   const [sponsorNow,sponsorFuture]=fd.get('sponsorChoice').split('-')
   const saved=await api('profile',{...Object.fromEntries(fd),privacyOptions:Object.fromEntries(Object.keys(privacyOptions).map(k=>[k,fd.has('privacy_'+k)])),sponsorNow,sponsorFuture,fullHistory:fd.has('fullHistory'),sponsor:sponsorNow==='previous'?data.profile?.sponsor:sponsorNow==='combined'?'yes':undefined,analystSpecialties:fd.has('analystSpecialties'),includeDataEntry:fd.has('includeDataEntry'),name:[fd.get('first'),fd.get('last')].join(' ').trim(),test:fd.has('test'),roles:fd.getAll('roles')});page='Overview';notify(saved.skipped?'Profile saved. A notice could not be confirmed. Check Settings.':'Answers saved. Search and auto-apply paused.')
  }else{
   const track=form.dataset.upload;const f=fd.get('file');
   if(!demo&&data.profile&&!data.profile.searchOnly&&!confirm(t('上传将暂停此账号的搜索和自动投递，继续吗？','Uploading will pause search and automatic submissions on this account. Continue?'))){b.disabled=false;return}
   if(f.size>1500000)throw Error('Please choose a PDF smaller than 1.5 MB.');
   b.textContent='Reading PDF…';
   const lib=await import('/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';
   const pdf=await lib.getDocument({data:await f.arrayBuffer(),isEvalSupported:false,stopAtErrors:true}).promise;
   let text=''
   try{
    if(pdf.numPages>10)throw Error('Use a PDF with 10 pages or fewer.')
    for(let i=1;i<=pdf.numPages;i++){
     const p=await pdf.getPage(i)
     text+=(await p.getTextContent()).items.map(x=>(x.str||'')+(x.hasEOL?'\n':' ')).join('')+'\n'
    }
   }finally{await pdf.destroy()}
   const info=resumeInfo(text)
   if(demo){
    if(!info.readable||!info.found.length)throw Error('No supported skills detected. Try a searchable PDF.')
    if(!data.files.some(x=>x.id.startsWith('preview-')))data.files.forEach(x=>x.track=null)
    data.current='preview-'+track
    data.files=[{id:data.current,track,filename:f.name,skills:JSON.stringify(info.found),created:Date.now()},...data.files.filter(x=>x.id!==data.current)]
    rerankDemo()
    page='Overview';render();notify(t('已识别技能 · ','Local preview · ')+info.found.join(', '));return
   }
   if(!info.readable&&!confirm(t('只能读到少量文字，建议使用可复制文字的 PDF。仍要保存吗？','Very little text was readable. Use a text PDF for better matches. Save this PDF anyway?')))throw Error('Select a searchable PDF to continue.')
   const {id}=await api('pdf',f,{'Content-Type':'application/pdf','X-Name':encodeURIComponent(f.name),'X-Skills':info.found.join('|'),'X-Track':track})
   imported=data.profile?null:{...info,id}
   page=data.managed&&!data.profile?'Settings':data.profile?.searchOnly&&tracks[track]&&!data.profile.roles.includes(tracks[track])?'Search':'Overview'
   notify(data.profile?.searchOnly?t('已更新匹配简历，原有投递记录保持不变。','Resume updated. Existing records unchanged.'):data.profile?'PDF updated. Search and auto-apply paused.':'Resume saved. Check your suggested details.')
  }
  await load()
  if(form.id==='prefs'&&returnApplication){
   const row=data.apps.find(j=>j.id===returnApplication)
   returnApplication=null
   if(row?.status==='review')await reviewForm(row)
  }
 }catch(err){notify(err.message);b.disabled=false;if(form.dataset.upload)b.textContent=t('重新上传','Try again')}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-do]');if(!b)return;e.preventDefault();
 const {do:act,id}=b.dataset;
 if(demo&&act==='try-fill'){
  for(const el of $('demo-fill').querySelectorAll('input[name]'))if(!el.value)el.value=data.profile[el.name]||''
  b.textContent='Review sample fields';return
 }
 if(act==='track'){
  trackGroup=trackGroup===id?'':id;trackerQuery=filter='';page='Applications';render();window.scrollTo(0,0);return
 }
 if(act==='full-profile'){page='Settings';render();if($('prefs')?.closest('details'))$('prefs').closest('details').open=true;$('prefs')?.scrollIntoView();return}
 if(act==='edit-search'){page='Search';render();window.scrollTo(0,0);return}
 if(act==='external')return externalForm()
 if(demo&&act==='version'){
  const f=data.files.find(x=>x.id===id)
  if(f){data.current=id;rerankDemo();render()}
  return
 }
 if(demo&&act==='run')return notify('Sample search only. Sign in to run a live search.')
 if(act==='pick'||act==='job'){
  if(!demo)api('views',{jobs:[id]}).catch(()=>notify('View history did not sync.'))
  return details(data.recs.concat(data.previous||[]).find(j=>j.id===id),true)
 }
 if(act==='bookmark'||demo&&act==='save'){
  b.disabled=true
  try{
   if(demo){
    const j=data.recs.find(x=>x.id===id)
    if(!j)return
    data.recs=data.recs.filter(x=>x!==j)
    data.apps.unshift({...j,id:'saved-'+id,job:'sample:'+id,status:'review',channel:'example',pdf:j.pdf||data.current,created:Date.now(),updated:Date.now()})
   }else await api('save',{job:id,pdf:data.recs.concat(data.previous||[]).find(j=>j.id===id)?.pdf,revision:data.revision})
   if(act==='save'){page='Applications';filter=trackGroup=trackerQuery='';modal.close()}
   await load();notify('Saved to Applications. No application sent.')
  }catch(err){notify(err.message);b.disabled=false}
  return
 }
 if(demo&&['reported','interview','offer','rejected','closed','skip','toggle'].includes(act)){
  if(act==='skip')data.recs=data.recs.filter(x=>x.id!==id)
  else if(act==='toggle')data.enabled=!data.enabled
  else Object.assign(data.apps.find(x=>x.id===id),{status:act,updated:Date.now()})
  modal.close();render();notify('Sample updated for this session.');return
 }
 if(act==='copy-field'){
  const input=b.closest('.answer')?.querySelector('input[readonly]')
  if(!input||!modal.open)return
  try{await navigator.clipboard.writeText(input.value);b.textContent='Copied'}
  catch{input.select();b.textContent='Selected · copy manually'}
  return
 }
 if(act==='continue-hold'||act==='save-handoff'){
  if(demo)return notify('Preview only. No application was sent.')
  if(data.managed)return
  b.disabled=true
  try{
   if(act==='save-handoff')await api('save',{job:id,pdf:data.recs.concat(data.previous||[]).find(j=>j.id===id)?.pdf,revision:data.revision})
   await load()
   const row=data.apps.find(j=>act==='save-handoff'?j.job===id:j.id===id)
   if(!row||!fileFor(row)||row.receiptAt||!(onHold(row)||row.status==='review'&&!row.stage&&row.detail?.startsWith('Saved for manual review.')))throw Error('Status changed. Check Applications before continuing.')
   details(row,false)
  }catch(err){notify(err.message);b.disabled=false}
  return
 }
 if(act==='answers'){
  returnApplication=modal.dataset.returnId;modal.close();page='Settings';render()
  const card=[...document.querySelectorAll('[data-company]')].find(c=>c.dataset.company===id)
  if(card)card.open=true
  $('savedAnswers').scrollIntoView({block:'start'});return
 }
 if(act==='fresh-window'){filters.days=id;pageSize=24;render();return}
 
 if(act in screens||['fresh-list','new-list','seen-list','all-list'].includes(act))returnApplication=null
 if(act==='close'){modal.close();return}
 if(act==='exit'){if(!demo)await api('logout',{});location.replace('/desk');return}
 if(act==='refresh-holds'&&!demo&&!data.managed){
  const button=e.target.closest('button')
  if(button.disabled)return
  const current=data
  const rows=current.apps.filter(j=>onHold(j)&&j.pdf===current.current).sort((a,b)=>b.updated-a.updated).slice(0,4)
  button.disabled=true
  try{
   let checked=0
   for(const row of rows){
    if(data!==current)return
    try{await api('prepare',{id:row.id,revision:current.revision,refreshReason:true});checked++}catch{}
   }
   if(data===current){await load();notify('Rechecked '+checked+' of '+rows.length+' recent holds. No applications sent.')}
  }finally{button.disabled=false}
  return
 }
 if(act==='enable-track'&&!demo&&!data.managed&&data.permit){
  if(!$('track-confirm')?.checked)return notify('Confirm the expanded roles first.')
  b.disabled=true
  try{
   await api('analyst-duties',{accept:true,scope:'data-track',allowUndated:!!$('track-undated')?.checked,revision:data.revision,since:data.permit.since,expires:data.permit.expires})
   await load();notify('Data track enabled. Daily cap, companies and end date are unchanged.')
  }catch(err){notify(err.message);b.disabled=false}
  return
 }
 if(act==='enable-duties'&&!demo&&data.permit){
  b.disabled=true
  try{
   await api('analyst-duties',{accept:true,scope:'analyst-duties',revision:data.revision,since:data.permit.since,expires:data.permit.expires})
   await load();notify('Description matching is on. Your end date and daily cap are unchanged.')
  }catch(err){notify(err.message);b.disabled=false}
  return
 }
 if(act==='held-list'){page='Applications';filter='review';render();$('filter')?.scrollIntoView({block:'center'});return}
 if(act==='clear-search'){filters={};pageSize=24;render();return}
 if(act==='more-jobs'){pageSize+=24;showResults();return}
 if(['Jobs','all-list','seen-list','new-list','fresh-list'].includes(act)){
  if(act==='fresh-list')filters={days:'7',order:'',noSenior:data.profile?.level!=='experienced'}
  else if(jobScope==='fresh-list')filters={}
  jobScope=act==='Jobs'?(data.profile&&data.current?'new-list':'all-list'):act
  pageSize=24
  if(act==='Jobs')filters={}
  historyMode=act==='seen-list';page='Jobs'
  if(act==='Jobs'||act==='fresh-list')window.scrollTo(0,0)
  if(demo||(act!=='Jobs'&&act!=='seen-list'&&data.browsing))render();else await load(page).catch(e=>notify(e.message))
  return
 }
 if(act in screens){page=act;filter=trackGroup=trackerQuery='';if(!demo&&page==='Overview'){window.scrollTo(0,0);load(page).catch(e=>notify(e.message));return}render();window.scrollTo(0,0);if(!demo&&!['Settings','Resumes','Overview'].includes(page))load(page).catch(e=>notify(e.message));return}
 if(act==='detail')return details(data.apps.find(x=>x.id===id),false)
 if(act==='csv')return download();
 if(act==='weekly'){
  const r=report(data.apps,data.permit),a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([weeklyCSV(r)],{type:'text/csv;charset=utf-8'}))
  a.download='AutoApplyDesk-week-'+r.days[6].date+'.csv'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000);return
 }
 if(demo&&act==='tailor')return tailorResume(id)
 if(demo&&act!=='remove'){modal.close();return notify('Demo only. Sign in to make changes.')}
 if(act==='delete'&&prompt('Permanently delete this workspace and all files? Type DELETE to confirm.')!=='DELETE')return;
 if(act==='remove')return deleteResume(id);
 b.disabled=true;
 try{
  if(act==='ops')return await showOps()
  if(act==='outcomes'){await api('outcomes',{enabled:!data.track});await load();notify(data.track?'Outcome tracking enabled.':'Outcome tracking disabled.');return}
  if(act==='tailor')return await tailorResume(id)
  if(act==='access')return await permissions()
  if(act==='revoke'){await api('access',{action:'revoke',id});return await permissions()}
  if(['inspect','operator-search','operator-pause'].includes(act)){
   if(act==='operator-pause'&&!confirm('Pause this candidate’s automatic submissions? Only the candidate can restart.'))return
   const {rows}=await api('access',{action:act.replace('operator-',''),id})
   const pane=$('shared20')
   pane.innerHTML='<div class="actions">'+btn('Refresh enabled search','operator-search','btn',id)+btn('Pause applications','operator-pause','btn',id)+'</div>'+rows.map(x=>'<div class="entry"><span>'+esc(x.company+' · '+x.title)+'</span>'+tag(x)+'</div>').join('')
   pane.scrollIntoView();return
  }
  if(act==='candidate-login'){
   if(!confirm('Continue on this device with '+data.managed.email+'? This switches the current login upon verification. The candidate must accept separately. No application will be sent.'))return
   location.assign((await api('candidate-login',{})).url);return
  }
  if(act==='take-draft'){
   await api('claim',{sameDevice:true,accept:true})
   location.replace('/desk');return
  }
  if(act==='people'){await showPeople();return}
  if(act==='discard'){
   if(prompt('Permanently delete the draft, resumes and history for '+data.managed.email+'? Type DELETE.')!=='DELETE')return
   await api('discard',{confirm:'DELETE',revision:data.revision});location.replace('/desk');return
  }
  if(act==='issue'||act==='revoke-code'){
   const {code}=await api('transfer',{issue:act==='issue'})
   await load()
   if(code){
    modal.innerHTML='<h2>Private handoff code</h2><p>Share privately only with '+esc(data.managed.email)+'. This code expires in 24 hours and replaces any previous one. No email was sent.</p><label>One-time code<input id="claimcode" readonly value="'+esc(code)+'"></label><p>Sign in to an empty Google beta desk, open Candidates and accept this draft. You will lose access after acceptance.</p>'+btn('Done','close')
    modal.showModal();$('claimcode').select()
   }else notify('Code revoked.')
   return
  }
  if(act==='skip'){await api('views',{jobs:[id],skip:true});modal.close();await load();notify('Skipped. This opening will not be recommended again.');return}
  if(act==='swap'){await api('swap',{id,revision:data.revision});modal.close();await load();notify('Resume updated for this job. No application sent.');return}
  if(act==='prepare'){await reviewForm(data.apps.find(x=>x.id===id));return}
  if(act==='pause'){await api('pause',{});await load();notify('Auto-apply paused. Pending attempts canceled.');return}
  if(act==='connect'){location.assign((await api('mail/start',{})).url);return}
  else if(act==='sync'){await api('mail/check',{});await load();notify('Checked Gmail connection and eligible applications.');return}
  else if(act==='unlink'){if(!confirm('Disconnect Gmail and pause automatic submissions?')){b.disabled=false;return}const res=await api('mail/disconnect',{});await load();notify(res.revoked?'Gmail disconnected':'Disconnected locally. Review access in your Google account.');return}
  else if(act==='toggle')await api('enable',{on:!data.enabled,revision:data.revision});
  else if(act==='save'){await api('save',{job:id,pdf:data.recs.concat(data.previous||[]).find(j=>j.id===id)?.pdf,revision:data.revision});page='Applications';filter=trackGroup=trackerQuery=''}
  else if(act==='delete'){await api('delete',{confirm:'DELETE'});location.replace('/desk');return}
  else if(['reported','interview','closed','offer','rejected'].includes(act))await api('status',{id,status:act});
  else await api(act,{id});
  modal.close();await load();notify('Workspace updated.')
 }catch(err){modal.close();notify(err.message)}finally{b.disabled=false}
});
load().then(()=>{
 let route=answerLink
 if(!demo)try{route=route||sessionStorage.getItem('answerLink');sessionStorage.removeItem('answerLink')}catch{}
 if(data&&!demo&&!data.managed&&['#answers','#answers-kbra','#privacy-options'].includes(route)){
  page='Settings';render()
  if(route==='#answers-kbra')document.querySelector('[data-company="'+kbra+'"]').open=true
  if(data.profile||route==='#privacy-options')$(route==='#privacy-options'?'privacyChoices':'savedAnswers').scrollIntoView({block:'start'})
  history.replaceState(null,'',selfURL)
 }
 if(!demo&&messages[authStatus])notify(messages[authStatus])}).catch(e=>{if(!document.getElementById('login')){app.innerHTML='<div class="loginLang">'+switcher()+'</div><main class="center"><section class="panel login">'+logo+'<h2>Workspace unavailable</h2><p>'+esc(e.message||'Please try again in a moment.')+'</p><div class="actions"><a class="btn primary" href="/desk">Retry</a><a class="textlink" href="/desk?preview=1#demo">View sample desk</a></div></section></main>'}});
function controls(){
 if(!data.supported?.length||data.profile?.searchOnly)return ''
 const p=data.profile,m=data.mailbox,permit=data.permit
 const pending=data.apps.filter(j=>['queued','filling'].includes(j.status)).length
 const paused=btn('Pause auto-apply','pause','btn')
 const state=permit?'On · until '+nice(permit.expires):'Off'
 const top='<section class="panel block auto"><div class="row"><div class="actions"><h2>Auto-apply</h2><span class="pill '+(permit?'green':'gray')+'">'+state+'</span></div>'+(permit?paused:'')+'</div>'
 const pdf=data.files.find(f=>f.id===data.current)
 const waiting=pending?'<p>'+pending+' queued or in progress. Pausing cancels pending attempts. It cannot recall information already sent.</p>'+(permit?'':btn('Cancel pending attempts','pause','textlink')):''
 if(!p||!pdf)return top+'<p>Search all connected companies. Set a daily limit and exclude or prioritize employers whenever you like.</p>'+btn(pdf?'Set preferences':'Upload resume',pdf?'Settings':'Resumes','btn')+'</section>'
 const r=p.filters||{excluded:[],priority:[],limit:1}
 const overview='<div class="auto-file"><b>'+esc(pdf.filename)+'</b><span>'+esc(p.email)+'</span><span>'+esc(p.roles.join(' · '))+'</span></div>'
 const approved=new Set(permit?JSON.parse(permit.companies):[])
 const additional=permit?permitted(r).filter(name=>!approved.has(name)).length:0
 const scopeNote=additional?'<p class="mini">'+additional.toLocaleString('en-US')+' other companies support form checks. They are outside your approved list. To add them, pause, review the updated list and enable auto-apply again.</p>':''
 const trackAvailable=dataTrack({...p,filters:{dataTrack:true}})
 const scopeText='Add Data Analyst, Data Scientist and Business Analyst roles. Related roles such as Operations and BI need data duties in the description. Allow minimum experience below 3 years. Employers with no stated sponsorship policy are included. Your answers stay unchanged.'
 const undatedText='If there is room after dated jobs, allow live data openings with no posting date first seen less than 7 days ago. Their actual age is unknown.'
 const undatedBox='<label class="ticks"><input type="checkbox" id="track-undated" '+(r.dataTrack&&r.allowUndated?'checked':'')+'>'+undatedText+'</label>'
 const extraScope=!trackAvailable?'':permit?r.dataTrack?'<p><b>Data track on</b> · '+(r.allowUndated?'Undated backup on':'Verified dates only')+'</p><p class="mini">'+scopeText+(r.allowUndated?' '+undatedText:'')+'</p>':data.managed||demo?'':'<details class="policy-info"><summary>Expand to data roles</summary><p>'+scopeText+'</p>'+undatedBox+'<label class="ticks"><input type="checkbox" id="track-confirm">I authorize these additional real applications with my current resume, companies, daily limit and expiration.</label>'+btn('Enable data track','enable-track','btn')+'</details>':'<div><label class="ticks"><input type="checkbox" id="data-track" '+(r.dataTrack?'checked':'')+'>Data track · '+scopeText+'</label>'+undatedBox+'</div>'
 const offerDuties=p.roles.includes('Data Analyst')&&!p.analystSpecialties
 const explanation='Include related analyst titles such as Product, Operations or BI only when the job description identifies an analytics tool and analytical work. The current description is checked again before submission.'
 const matchControl=!offerDuties?'':r.analystDuties?'<p><b>Analyst description matching on</b></p><p class="mini">'+explanation+'</p>':!data.managed&&!demo?'<details class="policy-info"><summary>Add related analyst roles</summary><p>'+explanation+'</p><p>Allow real applications under the current company list, daily cap and end date. Pause auto-apply to change these settings.</p>'+btn('Enable analyst applications by duties','enable-duties','btn')+'</details>':''
 if(permit)return top+overview+scopeNote+extraScope+(r.dataTrack?'':matchControl)+'<p><b>'+permit.limit_n+' per day</b> · '+approved.size+' approved companies</p><details class="policy-info"><summary>Approved company list</summary><p class="firms15">'+esc(JSON.parse(permit.companies).join(', '))+'</p></details><p class="mini">Priority · '+esc(r.priority.join(', ')||'None')+'　 Excluded · '+esc(r.excluded.join(', ')||'None')+'</p>'+waiting+'<p class="mini">Pause to change your limit or company preferences. Scheduled search stays on.</p></section>'
 const reason=data.managed?'Save the limit for handoff. Only the candidate can enable applications after Google verification and Gmail connection.':!p.first||!p.last||!p.phone?'Add your name and US phone in Settings.':p.work!=='yes'?'Check your US work authorization.':m?.state!=='linked'?'Connect Gmail to enable auto-apply.':m.email!==p.email?'Match your application email to your connected Gmail.':''
 const editor=(k,label,hint)=>'<div><label for="company-'+k+'">'+label+'</label><input id="company-'+k+'" placeholder="'+hint+'" value="'+esc(r[k].join(', '))+'" autocomplete="off" maxlength="1200"><select aria-label="Add to '+label+'" data-add="'+k+'"><option value="">+ Choose a company · type above to filter</option>'+companyNames.slice(0,60).map(n=>'<option>'+esc(n)+'</option>').join('')+'</select></div>'
 return top+overview+
 '<div class="auto-options"><div><b id="reach"></b><p class="mini">First 24 hours prioritized · Dated jobs under 7 days · Resets at midnight UTC</p></div><label>Daily application limit<select id="daily-auto">'+Array.from({length:maxAuto},(_,i)=>'<option value="'+(i+1)+'" '+(r.limit===i+1?'selected':'')+'>'+(i+1)+' per day</option>').join('')+'</select></label></div>'+
 extraScope+(offerDuties?'<label class="ticks"><input type="checkbox" id="duty-match" '+(r.analystDuties?'checked':'')+'>'+explanation+'</label>':'')+
 '<details class="company-policy"><summary>Company preferences <span class="mini" id="company-count"></span></summary><div class="setup">'+editor('excluded','Exclude from search and applications','e.g. Microsoft, Coinbase')+editor('priority','Prioritize matching roles','e.g. Figma, Reddit')+'</div><p class="mini">Use commas between names. Exclusions always win. Names outside our boards are saved for later.</p><p id="company-feedback"></p></details>'+
 '<details class="policy-info"><summary>View eligible companies and application details</summary><p class="firms15" id="eligible"></p><p>'+esc([p.first,p.last].filter(Boolean).join(' ')+' · '+(p.phone||'Phone missing'))+'</p><p>'+esc([p.home,p.linkedin,p.employer,p.jobTitle,'Work authorization · '+p.work,'Sponsorship · '+p.sponsor,p.locatedUS&&'Located in US · '+p.locatedUS,...[p.analystSpecialties?'Analyst specialties enabled':'',p.schoolName,p.studyField,p.graduation,p.gpa,p.github,p.experienceYears].filter(Boolean),...reusable(p).map(([l,v])=>l+' · '+v),...Object.keys(privacyOptions).filter(k=>p.privacyOptions?.[k]).map(k=>privacyOptions[k]),p.includeDataEntry&&'Additional analyst roles included',p.kbraReferred&&'KBRA referral · '+(p.kbraReferrer||yn(p.kbraReferred)),p.kbraConflict&&'KBRA disclosure · '+(p.kbraDisclosure||yn(p.kbraConflict)),...Object.keys(p.notices||{}).map(k=>noticeRules[k]?.company+' notice saved')].filter(Boolean).join(' / '))+'</p></details>'+
 '<p id="policy-error" class="error" role="alert"></p>'+waiting+
 '<button type="button" class="btn" id="save-filters">Save limit and company preferences</button>'+
 (reason?'<p>'+esc(reason)+'</p>'+(data.managed?'':btn('Preferences & Gmail','Settings')):pending?'':'<div class="auto-consent"><label>Authorization period<select id="permit-days"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option></select></label><p>By enabling, I authorize real applications to eligible companies for the selected period, including while offline. I confirm my PDF, contact details, location and saved answers are accurate and may be shared. Greenhouse, Ashby and Lever forms require a current posting, a supported layout and complete answers. Workday and SmartRecruiters open on the employer site. Missing answers stay in review. Uncertain sends reserve a slot and are never retried.</p><button type="button" class="btn primary" id="start-auto">Enable auto-apply</button></div>')+'</section>'
}
function bindControls(){
 if(!$('daily-auto'))return
 const view=data
 const read=k=>$('company-'+k).value.split(/[,，;\n]/).map(x=>x.trim()).filter(Boolean)
 const update=()=>{
  const err=$('policy-error'),start=$('start-auto')
  err.textContent=''
  if(start)start.disabled=true
  try{
   const filters=policy({dataTrack:!!$('data-track')?.checked,allowUndated:!!$('track-undated')?.checked,analystDuties:!!$('duty-match')?.checked,limit:Number($('daily-auto').value),excluded:read('excluded'),priority:read('priority')})
   const companies=permitted(filters,view.supported)
   const {excluded,priority}=filters
   const known=companyNames.filter(c=>!excluded.includes(c))
   const unknown=[...excluded,...priority].filter(n=>!companyNames.includes(n))
   $('reach').textContent=(known.length===companyNames.length?'Search all '+known.length:'Search '+known.length)+' career sources · '+companies.length+' supported for form checks'
   $('eligible').textContent=companies.join(', ')||'No eligible companies.'
   for(const opt of document.querySelectorAll('[data-add="priority"] option'))opt.disabled=excluded.includes(opt.value)
   $('company-count').textContent=excluded.length||priority.length?excluded.length+' excluded · '+priority.length+' priority':'Optional'
   $('company-feedback').textContent=(unknown.length?'Outside our boards · '+unknown.join(', ')+'. ':'')+(priority.length?'Priority · '+priority.join(', '):'')
   if(!companies.length)err.textContent='No eligible companies. Change exclusions to enable auto-apply.'
   else if(start)start.disabled=false
   return {filters,companies}
  }catch(e){err.textContent=e.message}
 }
 if($('data-track')){
  const syncTrack=()=>{
   const active=$('data-track').checked
   if(!active)$('track-undated').checked=false
   $('track-undated').disabled=!active
   if($('duty-match'))$('duty-match').disabled=active
   update()
  }
  $('data-track').onchange=syncTrack
  syncTrack()
 }
 for(const k of ['priority','excluded'])$('company-'+k).oninput=()=>{
  const q=$('company-'+k).value.split(',').pop().trim().toLowerCase()
  document.querySelector('[data-add="'+k+'"]').innerHTML='<option value="">+ Choose a company · type above to filter</option>'+companyNames.filter(n=>n.toLowerCase().includes(q)).slice(0,60).map(n=>'<option>'+esc(n)+'</option>').join('')
  update()
 }
 document.querySelectorAll('[data-add]').forEach(s=>s.onchange=()=>{
  const k=s.dataset.add,other=k==='excluded'?'priority':'excluded'
  if(!s.value)return
  const current=read(k)
  if(current.length&&!companyNames.includes(current.at(-1))&&s.value.toLowerCase().includes(current.at(-1).toLowerCase()))current.pop()
  if(!current.includes(s.value))current.push(s.value)
  $('company-'+k).value=current.join(', ')
  if(k==='excluded')$('company-'+other).value=read(other).filter(n=>n.toLowerCase()!==s.value.toLowerCase()).join(', ')
  s.value='';update()
 })
 const save=async start=>{
  if(demo)return notify('Demo only. No changes saved.')
  const selection=update()
  if(!selection||(start&&!selection.companies.length))return
  const box=$('daily-auto').closest('.auto')
  const elems=box.querySelectorAll('button,input,select')
  elems.forEach(e=>e.disabled=true)
  try{
   await api(start?'permit':'filters',{...(start?{...selection,days:Number($('permit-days').value)}:{filters:selection.filters}),revision:view.revision,scope:'all-supported',accept:start})
   await load();notify(start?'Auto-apply and search are on.':'Limit and preferences saved. Auto-apply is off.')
  }catch(e){
   if(!box.isConnected)return
   elems.forEach(el=>el.disabled=false)
   update();$('policy-error').textContent=e.message
  }
 }
 $('save-filters').onclick=()=>save(false)
 if($('start-auto'))$('start-auto').onclick=()=>save(true)
 update()
}
async function confirmRequest(e,path,payload){
 const b=e.submitter;b.disabled=true
 try{await api(path,payload);modal.close();await load();notify(path==='permit'?'Automatic applications enabled':'Queued for one cloud attempt. Follow its status in Applications.')}
 catch(err){if($('notice'))$('notice').textContent=err.message;else notify(err.message);b.disabled=false}
}
async function reviewForm(j){
 modal.dataset.returnId=j.id
 const form=await api('prepare',{id:j.id,revision:data.revision})
 const f=data.files.find(f=>f.id===j.pdf),m=data.mailbox
 const blocked=[...form.manual]
 if(data.managed)blocked.push('Draft only. The candidate must authorize submissions after handoff.');else if(!m||m.email!==data.profile.email||m.state!=='linked')blocked.push('Connect matching Gmail in Settings before submitting.')
 const counts=reviewSummary(form.fields,!!f)
 const summary='<p class="mini">Known fields · '+counts.prepared+' prepared · '+counts.missing+' missing from profile · '+counts.review+' to review</p>'
 for(const x of form.fields){
  if(x.source==='profile'&&x.required&&(!x.value||x.name==='resume'&&!f))blocked.push(x.name==='resume'?'Check the linked resume.':'Add '+x.label+' in Settings.')
 }
 const fields=form.fields.map(x=>{
  const title=esc(x.label)
  const policyLink=x.policyLink?'<p><a class="textlink" target="_blank" rel="noopener noreferrer" href="'+esc(x.policyLink)+'">View employer policy ↗</a></p>':''
  if(x.source==='profile')return policyLink+'<div class="answer"><span>'+title+'</span><b>'+esc((x.name==='resume'?f?.filename:x.value)||'Missing')+'</b></div>'
  if(blocked.length)return '<div class="answer"><span>'+title+'</span><b>Complete on employer site</b></div>'
  if(x.notice)return '<p>'+noticeLinks(x.notice)+'</p><label class="ticks"><input type="checkbox" required name="'+esc(x.name)+'" value="Acknowledge/Confirm">'+title+'</label>'
  if(x.policy&&x.options.length===1)return policyLink+'<label class="ticks"><input type="checkbox" required name="'+esc(x.name)+'" value="'+esc(x.options[0])+'">'+title+'</label>'
  const rec=!x.options.length&&!x.notice&&!x.policy?suggest(x.label,data.profile):null
  const hint=rec?'<small class="mini">Suggested from your profile · '+esc(rec.value)+' · review before using</small>':''
  const options=x.options.map(v=>'<option>'+esc(v)+'</option>').join('')
  return policyLink+'<label>'+title+hint+(options?'<select name="'+esc(x.name)+'" required><option value="">Choose an answer</option>'+options+'</select>':'<textarea rows="3" required maxlength="2500" name="'+esc(x.name)+'"></textarea>')+'</label>'
 }).join('')
 modal.innerHTML='<div class="row"><strong>'+esc(j.company)+'</strong>'+btn('Close ×','close','textlink')+'</div><h2>'+esc(j.title)+'</h2><p>'+esc(j.location)+'</p>'+(form.kind?'<p>Final form checks run on the employer site. Extra questions and verification return to review.</p>':'')+(form.fields.some(x=>x.source==='answer')?'<p>'+btn('Save recurring answers in Settings','answers','textlink',form.board)+' · Saving pauses automatic applications.</p>':'')+summary+'<form id="review">'+fields+'<p class="error" id="notice">'+esc(blocked.join(' '))+'</p>'+(blocked.length?'<a class="btn primary" target="_blank" rel="noopener noreferrer" href="'+esc(j.url)+'">Open employer site ↗</a>':'<label class="ticks"><input type="checkbox" required>I confirm these answers and authorize one real application to '+esc(j.company)+' for this job using the PDF shown above.</label><button class="btn primary">Queue application</button>')+'</form>'
 if(!modal.open)modal.showModal()
 $('review').onsubmit=async e=>{e.preventDefault();if(!blocked.length)await confirmRequest(e,'queue',{id:j.id,revision:data.revision,signature:form.signature,answers:Object.fromEntries(new FormData(e.target)),accept:true})}
}
