import {matchesTab,fillPage} from './apply.mjs'
const el=id=>document.getElementById(id)
let packet
el('file').onchange=async()=>{
 el('fill').disabled=true
 el('review').textContent=''
 try{
  const f=el('file').files[0]
  if(!f||f.size>12000)throw Error()
  const p=JSON.parse(await f.text())
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  if(!matchesTab(tab.url,p)||!p.contact?.email||!p.contact?.first)throw Error()
  packet=p
  el('review').textContent=p.company+' · '+p.title+' · '+p.contact.email
  el('status').textContent=''
  el('fill').disabled=false
 }catch{el('status').textContent='Open the original posting or its Apply page and select the matching file.'}
}
el('fill').onclick=async()=>{
 el('fill').disabled=true
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  if(!matchesTab(tab.url,packet))throw Error()
  const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fillPage,args:[packet,tab.url]})
  el('status').textContent=result
 }catch{el('status').textContent='Unable to verify this tab. Nothing was submitted.'}
}
