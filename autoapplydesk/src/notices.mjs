import {noticeRules,kbra} from '../public/answers.mjs'
import {hash} from './queue.mjs'

// Fixed official HTTPS destinations, no redirects, no applicant or job data in requests.
export async function noticeVersion(board,request=fetch){
 if(!Object.hasOwn(noticeRules,board))return ''
 const rule=noticeRules[board]
 try{
  const bodies=await Promise.all(rule.links.map(async ([title,url])=>{
   const res=await request(url,{redirect:'error',signal:AbortSignal.timeout(7000),cache:'no-store'})
   if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))throw Error('notice')
   const html=await res.text()
   const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||''
   const content=main.replace(/<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ')
   const text=content.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()
   if(text.length<8000||!text.toLowerCase().includes(title.replace(/^(KBRA|Greenhouse) /,'').toLowerCase())||board===kbra&&url.includes('kbra.com')&&!text.includes('Applicants'))throw Error('notice')
   // The provider changes the opaque email-protection fragment on every response.
   return [text,[...content.matchAll(/<a\b[^>]*?\shref="([^"]+)"/gi)].map(m=>m[1].replace(/^(\/cdn-cgi\/l\/email-protection)#[a-f0-9]+$/i,'$1'))]
  }))
  return hash(JSON.stringify([board,rule,bodies]))
 }catch{return ''}
}
export function inScope(board,job,p){
 if(board!==kbra)return board==='cloudflare'
 return p.locatedUS==='yes'&&/^new york(?: city)?, (?:ny|new york)(?:, (?:usa|united states))?$/i.test(p.home)&&/^new york(?: city)?, (?:ny|new york)$/i.test(job.location)
}
export async function recordNotices(old,p,v,versionFor=noticeVersion){
 const saved={}
 const same=['first','last','email'].every(k=>old?.[k]===p[k])
 await Promise.all(Object.keys(noticeRules).map(async board=>{
  const previous=old?.notices?.[board],value=v['read_'+board]
  if(value==='keep'&&same&&previous){saved[board]=previous;return}
  if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))return
  const version=await versionFor(board)
  if(version&&version===value)saved[board]={version,at:Date.now()}
 }))
 return saved
}
