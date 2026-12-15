import {provider,validJobKey,upstreamSlug,sources} from '../public/catalog.mjs'
import {workdayRoot} from './feeds.mjs'
import {one} from './queue.mjs'
import {constraints} from './hosted.mjs'
export function textOnly(s){
 return String(s||'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim().slice(0,45000)
}
export async function description(j,request=fetch){
 if(!validJobKey(j.id))throw Error('changed')
 const [k,id]=j.id.split(':'),v=provider(k),slug=upstreamSlug(k)
 if(sources[k]!==j.company||!/^[\w-]+$/.test(slug))throw Error('changed')
 const read=async url=>{
  const r=await request(url,{redirect:'manual',signal:AbortSignal.timeout(12000)})
  if(!r.ok)throw Error('closed')
  return r.json()
 }
 let text,title
 if(v==='workday'){
  const {tenant,site,origin}=workdayRoot(k)
  const u=new URL(j.url),path=u.pathname.slice(site.length+1)
  if(u.origin!==origin||!u.pathname.startsWith('/'+site+'/job/')||!/^\/job\/[\w.%,+()~-]+\/[\w.%,+()~-]+$/.test(path)||/\.\.|%2f|%5c|%25/i.test(path))throw Error('changed')
  const raw=await read(origin+'/wday/cxs/'+tenant+'/'+site+path)
  const info=raw.jobPostingInfo
  if(!info||info.jobReqId!==id)throw Error('changed')
  title=info.title;text=info.jobDescription
 }else if(v==='smartrecruiters'){
  const raw=await read('https://api.smartrecruiters.com/v1/companies/'+slug+'/postings/'+id)
  if(String(raw.id)!==id||raw.company?.identifier?.toLowerCase()!==slug.toLowerCase())throw Error('changed')
  title=raw.name;text=Object.values(raw.jobAd?.sections||{}).map(s=>s.text).join(' ')
 }else if(v==='ashby'){
  const raw=(await read('https://api.ashbyhq.com/posting-api/job-board/'+slug)).jobs?.find(x=>x.id===id&&x.isListed)
  if(!raw||raw.jobUrl!==j.url)throw Error('changed')
  title=raw.title;text=raw.descriptionPlain
 }else if(v==='lever'){
  const raw=await read('https://api.lever.co/v0/postings/'+slug+'/'+id+'?mode=json')
  if(raw.id!==id||raw.hostedUrl!==j.url)throw Error('changed')
  title=raw.text;text=[raw.descriptionPlain,...(raw.lists||[]).map(x=>x.content),raw.additionalPlain].join(' ')
 }else{
  const raw=await read('https://boards-api.greenhouse.io/v1/boards/'+slug+'/jobs/'+id)
  if(String(raw.id)!==id)throw Error('changed')
  title=raw.title;text=raw.content
 }
 if(title?.trim()!==j.title.trim()||!textOnly(text))throw Error('changed')
 return textOnly(text)
}
export async function analyze(db,a,id){
 const job=await one(db,'SELECT * FROM jobs WHERE id=? AND seen>?',id,Date.now()-86400000)
 if(job)try{
  const text=await description(job)
  return {text,flags:constraints(JSON.parse(a.prefs)||{},text)}
 }catch{}
 throw Object.assign(Error('Current description unavailable. Paste the original job description to tailor locally.'),{status:409})
}
