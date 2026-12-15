export function matchesTab(tab,packet){
 try{
  const u=new URL(tab),target=new URL(packet.url)
  if(packet.version!==1||u.protocol!=='https:'||u.origin!==target.origin||u.port||!/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/.test(u.hostname))return false
  const clean=s=>s.replace(/^\/[a-z]{2}-[A-Z]{2}\//,'/').replace(/\/$/,'')
  const p=clean(target.pathname)
  return /^\/[\w-]+\/job\/[\w.%,+()~-]+\/[\w.%,+()~-]+$/.test(p)&&!/%2f|%5c|%25/i.test(p)&&(clean(u.pathname)===p||clean(u.pathname).startsWith(p+'/apply/')||clean(u.pathname)===p+'/apply')
 }catch{return false}
}
export function fillPage(packet,expected){
 if(location.href!==expected)return 'The tab changed. Reopen the helper.'
 const fields={legalNameSection_firstName:'first',legalNameSection_lastName:'last',phoneNumber:'phone',addressSection_city:'city',addressSection_postalCode:'postal',email:'email',emailAddress:'email'}
 Object.assign(fields,{schoolName:'schoolName',fieldOfStudy:'studyField',linkedIn:'linkedin',github:'github',jobTitle:'jobTitle',companyName:'employer'})
 const names={'first name':'first','last name':'last','phone number':'phone','email address':'email','city':'city','postal code':'postal','zip code':'postal','university name':'schoolName','school name':'schoolName','field of study':'studyField','linkedin profile url':'linkedin','github url':'github','most recent job title':'jobTitle','current or most recent employer':'employer'}
 let n=0
 const list=[]
 for(const e of document.querySelectorAll('input')){
  if(!['text','email','tel','url'].includes(e.type)||e.disabled||e.readOnly||e.value||!e.getClientRects().length||e.getAttribute('aria-hidden')==='true'||e.type==='password'||e.closest('[data-automation-id*="login" i], [data-automation-id*="reference" i], [data-automation-id*="emergency" i], form:has(input[type=password])'))continue
  const k=e.dataset.automationId||''
  const label=(e.labels?.[0]?.innerText||e.getAttribute('aria-label')||'').toLowerCase().replace(/[*:]/g,'').trim()
  const name=Object.hasOwn(fields,k)?fields[k]:null
  if(!name||!Object.hasOwn(names,label)||names[label]!==name)continue
  const value=packet.contact[name]
  if(typeof value==='string'&&value.length&&value.length<=180)list.push({e,name,value})
 }
 for(const {e,name,value} of list){
  if(list.filter(row=>row.name===name).length!==1||!e.isConnected||e.value||location.href!==expected)continue
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,value)
  for(const type of ['input','change','blur'])e.dispatchEvent(new Event(type,{bubbles:true}))
  if(e.value===value)n++
 }
 return n+' field(s) filled. Review each field. No submission made.'
}
