import {matchesTab,fillPage} from './apply.mjs'
const el=id=>document.getElementById(id)
const active=async()=>(await chrome.tabs.query({active:true,currentWindow:true}))[0]
function clearView(){
 el('fill').hidden=el('use').hidden=true
 el('choices').replaceChildren()
 el('review').textContent=''
 el('status').textContent=''
}
const summary=p=>[p.company,p.title,p.contact.email].join(' · ')
async function scan(tab,p){
 clearView()
 if(!p||!matchesTab(tab.url,p)||!p.contact?.email||!p.contact.first)throw Error()
 el('review').textContent=summary(p)
 const run=async (contact,chosen)=>{
  const current=await active()
  if(current.id!==tab.id||current.url!==tab.url||!matchesTab(current.url,p)||p.version===2&&p.until<=Date.now())throw Error()
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fillPage,args:[{contact},tab.url,chosen]})
  if(!result||result.error)throw Error()
  return result
 }
 const {choices}=await run(p.contact,[])
 const items=choices.map(({name,label})=>{
  const row=document.createElement('label'),box=document.createElement('input')
  box.type='checkbox';box.checked=true
  row.append(box,document.createTextNode(' '+label+' · '+p.contact[name]))
  el('choices').append(row)
  return {box,name,label}
 })
 el('status').textContent=items.length?'Review the fields before filling.':'No unique blank fields found. Use the saved answers on your desk.'
 el('fill').hidden=!items.length
 el('fill').onclick=async()=>{
  el('fill').hidden=true
  const chosen=items.filter(x=>x.box.checked).map(({name,label})=>({name,label}))
  try{
   const {filled}=await run(Object.fromEntries(chosen.map(x=>[x.name,p.contact[x.name]])),chosen)
   el('status').textContent=filled+' fields filled. Check the page before submitting.'
  }catch{el('status').textContent='Job changed or access expired. Reopen the helper.'}
 }
}
async function start(){
 const tab=await active()
 if(new URL(tab.url).origin==='https://app.autoapplydesk.com'){
  const [{result:p}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
   if(location.origin!=='https://app.autoapplydesk.com'||location.pathname!=='/desk')return null
   const panel=document.querySelector('dialog[open] details[open][data-transfer]')
   if(!panel)return null
   const packet=JSON.parse(panel.dataset.transfer)
   if(!panel.querySelector('input')?.checked)for(const key of ['linkedin','github','portfolio','jobTitle','employer','schoolName','studyField'])delete packet.contact[key]
   return packet
  }})
  if(!p||!matchesTab(p.url,p))throw Error()
  el('review').textContent=summary(p)
  el('status').textContent=Object.entries(p.contact).filter(x=>x[1]).map(x=>x[1]).join(' · ')
  el('use').hidden=false
  el('use').onclick=async()=>{
   await chrome.storage.session.set({job:{...p,until:Date.now()+900000}})
   clearView();el('status').textContent='Open the employer form, then click the extension again.'
  }
 }else{
  const {job}=await chrome.storage.session.get('job')
  if(!job||job.until<=Date.now()){await chrome.storage.session.remove('job');throw Error()}
  await scan(tab,job)
 }
}
el('clear').onclick=async()=>{await chrome.storage.session.remove('job');location.reload()}
el('file').onchange=async()=>{
 try{
  clearView()
  const f=el('file').files[0]
  if(!f||f.size>12000)throw Error()
  const p=JSON.parse(await f.text())
  if(p.version!==1)throw Error()
  await scan(await active(),p)
 }catch{el('status').textContent='Choose a matching Workday file on the correct job.'}
}
start().catch(()=>{el('status').textContent='Open Autofill in a job on your desk first. Only that job can use these answers.'})
