export function matchesTab(tab,packet){
 try{
  const u=new URL(tab),target=new URL(packet.url)
  if(![1,2].includes(packet.version)||u.protocol!=='https:'||u.origin!==target.origin||u.port||u.username||u.password||target.username||target.password)return false
  if(/%2f|%5c|%25/i.test(target.pathname+u.pathname))return false
  const clean=s=>s.replace(/^\/[a-z]{2}-[A-Z]{2}\//,'/').replace(/\/$/,'')
  if(/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/.test(u.hostname)){
   const p=clean(target.pathname),path=clean(u.pathname)
   return /^\/[\w-]+\/job\/[\w.%,+()~-]+\/[\w.%,+()~-]+$/.test(p)&&(path===p||path.startsWith(p+'/apply/')||path===p+'/apply')
  }
  if(packet.version!==2)return false
  const p=target.pathname.replace(/\/$/,''),path=u.pathname.replace(/\/$/,'')
  if(u.hostname==='job-boards.greenhouse.io'||u.hostname==='boards.greenhouse.io'){
   const id=p.split('/').at(-1)
   return /^\/[\w-]+\/jobs\/[1-9]\d{0,14}$/.test(p)&&path===p&&u.searchParams.getAll('gh_jid').every(x=>x===id)
  }
  if(!/^\/[\w-]+\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(p))return false
  if(u.hostname==='jobs.ashbyhq.com')return path===p||path===p+'/application'
  return u.hostname==='jobs.lever.co'&&(path===p||path===p+'/apply')
 }catch{return false}
}
// Injected as a standalone function. The scan never reads or returns existing answers.
export function fillPage(packet,expected,approved){
 if(location.href!==expected)return {error:'The tab changed. Reopen the helper.'}
 const workday=location.hostname.endsWith('.myworkdayjobs.com')
 const ids={legalNameSection_firstName:'first',legalNameSection_lastName:'last',phoneNumber:'phone',addressSection_city:'city',addressSection_postalCode:'postal',email:'email',emailAddress:'email',schoolName:'schoolName',fieldOfStudy:'studyField',linkedIn:'linkedin',github:'github',jobTitle:'jobTitle',companyName:'employer'}
 const names={'first name':'first','given name':'first','last name':'last','family name':'last','full name':'name','phone':'phone','phone number':'phone','mobile phone':'phone','email':'email','email address':'email','city':'city','postal code':'postal','zip code':'postal','university name':'schoolName','school name':'schoolName','field of study':'studyField','linkedin':'linkedin','linkedin profile':'linkedin','linkedin profile url':'linkedin','linkedin url':'linkedin','github':'github','github url':'github','github profile':'github','portfolio url':'portfolio','most recent job title':'jobTitle','current or most recent employer':'employer','current company':'employer'}
 const list=[]
 for(const e of document.querySelectorAll('input')){
  if(!['text','email','tel','url'].includes(e.type)||e.disabled||e.readOnly||e.value||!e.getClientRects().length||e.closest('[hidden],[inert],[aria-hidden=true],[data-automation-id*="login" i], [data-automation-id*="reference" i], [data-automation-id*="emergency" i], form:has(input[type=password])'))continue
  const label=(e.labels?.[0]?.innerText||e.getAttribute('aria-label')||'').toLowerCase().replace(/[*:]/g,'').replace(/✱\s*$/,'').replace(/\s+/g,' ').trim()
  if(!Object.hasOwn(names,label))continue
  const name=names[label],key=e.dataset.automationId||''
  if(workday&&(!Object.hasOwn(ids,key)||ids[key]!==name))continue
  if(/reference|emergency|referr|guardian|manager|parent|consent|agree|sponsor|login|password|verify|confirm|demographic/i.test([e.name,e.id,e.getAttribute('aria-label'),e.closest('fieldset')?.querySelector('legend')?.textContent].join(' ')))continue
  if(e.type==='email'&&name!=='email'||e.type==='tel'&&name!=='phone'||e.type==='url'&&!['github','linkedin','portfolio'].includes(name))continue
  const value=packet.contact[name]
  if(typeof value==='string'&&value.trim()&&value.length<=240&&(e.maxLength<0||value.length<=e.maxLength))list.push({e,name,value,label})
 }
 const choices=[]
 let filled=0
 for(const {e,name,value,label} of list){
  if(list.filter(row=>row.name===name).length!==1||!e.isConnected||e.value||location.href!==expected)continue
  choices.push({name,label})
  if(!approved?.some(x=>x.name===name&&x.label===label))continue
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value)
  for(const type of ['input','change','blur'])e.dispatchEvent(new Event(type,{bubbles:true}))
  if(e.value===value)filled++
 }
 return {choices,filled}
}
