import {target} from './refresh-target.mjs'
import {provider,uuidPattern,upstreamSlug} from '../public/catalog.mjs'
import {DAY,sourceDate} from '../public/freshness.mjs'
import {dateLeverRows} from './lever-date.mjs'
import {jobFamilies} from '../public/discovery.mjs'
import {locationOK} from '../public/match.mjs'

function usLocation(label,country,remote){
  const us=country && /^(US|USA|United States(?: of America)?)$/i.test(country)
  if(country && !us) return ''
  if(!us && !locationOK(label)) return ''
  return [label, us && !/\b(US|USA|United States)\b/i.test(label) && 'United States', remote && !/remote/i.test(label) && 'Remote'].filter(Boolean).join(' · ')
}
function postingLink(base,board,id,link){
  if(typeof link==='string'){
    try{
      const u=new URL(link)
      const [,slug,key,...rest]=u.pathname.split('/')
      if(u.origin===base && !rest.length && /^[a-zA-Z0-9_-]+$/.test(slug) && slug.toLowerCase()===upstreamSlug(board).toLowerCase() && key===id)return base+u.pathname
    }catch{}
  }
  return base+'/'+upstreamSlug(board)+'/'+id
}
export function normalizeFeed(board,rows){
  if(!Array.isArray(rows)) throw Error('Invalid board response')
  const kind=provider(board)
  if(rows.some(j=>!j || (kind==='greenhouse' ? !Number.isSafeInteger(j.id) || typeof j.title!=='string' : !uuidPattern.test(j.id) || typeof (kind==='ashby'?j.title:j.text)!=='string'))) throw Error('Incomplete posting record')
  if(kind==='greenhouse') return rows
  const normalized=[]
  for(const j of rows){
    let location,title,date,url
    if(kind==='ashby'){
      if(!j.isListed) continue
      location=[...new Set([j,...(j.secondaryLocations||[])].map(l=>usLocation(l.location||'',l.address?.postalAddress?.addressCountry,j.workplaceType==='Remote')).filter(Boolean))].join(' / ')
      title=j.title; date=j.publishedAt; url=postingLink('https://jobs.ashbyhq.com',board,j.id,j.jobUrl)
    }else{
      location=usLocation(j.categories?.location||'',j.country,j.workplaceType==='remote')
      title=j.text; date=j.publishedAt||null; url=postingLink('https://jobs.lever.co',board,j.id,j.hostedUrl)
    }
    if(location) normalized.push({id:j.id,title,location:{name:location},first_published:date,publicUrl:url})
  }
  return normalized
}
function snapshotRows(board,raw){
  const items=normalizeFeed(board,raw)
  Object.defineProperty(items,'total',{value:raw.length})
  return items
}
export async function fetchBoard(board,request=fetch,history=[],now=Date.now()){
  const kind=provider(board)
  const read=async url=>{
    const res=await request(url,{redirect:'manual',signal:AbortSignal.timeout(14000)})
    if(!res.ok) throw Error('HTTP '+res.status)
    return res.json()
  }
  if(kind==='workday')return workday(board,request,now)
  if(kind==='smartrecruiters')return smart(board,read)
  if(kind==='lever'){
    const rows=[], seen=new Set()
    for(let skip=0;skip<10000;skip+=100){
      const page=await read('https://api.lever.co/v0/postings/' + upstreamSlug(board) + '?mode=json&limit=100&skip='+skip)
      if(!Array.isArray(page)||page.length>100)throw Error('Invalid Lever page')
      for(const row of page){
        if(!row||seen.has(row.id))throw Error('Incomplete Lever snapshot')
        seen.add(row.id);rows.push(row)
      }
      if(page.length<100){
        const items=snapshotRows(board,rows)
        await dateLeverRows(board,items,rows,request,history,now)
        return items
      }
    }
    throw Error('Incomplete Lever snapshot')
  }
  const url=kind==='ashby'?'https://api.ashbyhq.com/posting-api/job-board/'+upstreamSlug(board):'https://boards-api.greenhouse.io/v1/boards/' + upstreamSlug(board) + '/jobs'
  const data=await read(url)
  if(kind==='greenhouse' && Number.isInteger(data.meta?.total) && data.meta.total!==data.jobs?.length)throw Error('Incomplete Greenhouse snapshot')
  return snapshotRows(board,data.jobs)
}

// Public, first-party career search. Workday often returns only relative dates.
// A rolling page must not mark the unseen remainder as closed.
import {boardInfo} from '../public/catalog.mjs'
export function workdayRoot(board){
 const [,kind,tenant,,info]=boardInfo(board)||[]
 if(kind!=='workday'||!/^wd\d+\/[a-z0-9_-]+$/i.test(info)||!/^[a-z0-9-]+$/.test(tenant))throw Error('Unknown tenant')
 const [cluster,site]=info.split('/')
 return {origin:'https://'+tenant+'.'+cluster+'.myworkdayjobs.com',tenant,site}
}
// A Workday calendar day is usable only when the live requisition and
// search results agree. Never convert the crawl time into a posting date.
function relativeDays(label){
 const hit=/^Posted (Today|Yesterday|[1-9]\d? Days? Ago)$/i.exec(label||'')
 if(!hit)return null
 return /^today/i.test(hit[1])?0:/^yesterday/i.test(hit[1])?1:parseInt(hit[1],10)
}
export function workdayDay(item,detail,now){
 const day=detail?.startDate,age=relativeDays(item.postedOn)
 if(age===null||age>=30||detail?.posted!==true||detail.canApply!==true||
    detail.jobReqId!==item.id||detail.title!==item.title||detail.externalUrl!==item.publicUrl||
    detail.country?.descriptor!=='United States of America'||relativeDays(detail.postedOn)!==age||
    typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))return null
 const midnight=day+'T00:00:00+14:00'
 if(!sourceDate(midnight,now)||day>new Date(now).toISOString().slice(0,10))return null
 // Allow time zone differences only when this relative day is possible.
 const diff=now-Date.parse(day+'T00:00:00Z')-age*DAY
 if(diff < -14*3600000 || diff>=DAY+12*3600000)return null
 if(detail.endDate!=null&&(!/^\d{4}-\d\d-\d\d$/.test(detail.endDate)||
   !(sourceDate(detail.endDate+'T00:00:00+14:00',Number.MAX_SAFE_INTEGER)>now)))return null
 return midnight
}
// Count-only search rows have no usable location until an employer detail
// confirms a US primary location. Never infer a country from the URL.
const locationCount=name=>/^(?:[2-9]|[1-9]\d{1,3}) Locations$/i.test(name)
const unresolved=j=>locationCount(j.location.name)
async function workday(board,request,now){
 const queries=['data','analyst','machine learning','software engineer','business intelligence','analytics']
 const minute=Math.floor(now/60000)
 const picked=[queries[0],queries[1+minute%(queries.length-1)]]
 // Keep the original pair's shared time budget, but stop issuing requests
 // as soon as this employer throttles the search.
 const signal=AbortSignal.timeout(12000),results=[]
 let limited=false
 for(const query of picked){
  if(signal.aborted)break
  try{results.push(await workdayPage(board,request,query,signal))}
  catch(error){if(error?.message==='Workday 429'){limited=true;break}}
 }
 if(!results.length)throw Error(limited?'Workday 429':'Workday unavailable')
 // Broad searches on large tenants can bury every analyst behind page one.
 if(results.length===2&&results[0].more&&!results.flat().some(j=>!unresolved(j)&&/\bdata analyst\b/i.test(j.title))){
  try{results.push(await workdayPage(board,request,'data analyst'))}
  catch(error){limited=error?.message==='Workday 429'}
 }
 // Prefer a concrete listing if the same requisition occurs in two queries.
 const unique=new Map()
 for(const j of results.flat())if(!unique.has(j.id)||!unresolved(j))unique.set(j.id,j)
 const items=[...unique.values()]
 if(limited)return Object.assign(items.filter(j=>!unresolved(j)),{partial:true})
 const {origin,tenant,site}=workdayRoot(board)
 const rank=j=>/\b(senior|sr|manager|lead|director|principal|staff)\b/i.test(j.title)?2:
  /\b(data analyst|data scientist|business analyst|operations? analyst|bi analyst)\b/i.test(j.title)?0:1
 // Keep concrete US sites first. Within each group, prefer recent titles
 // that trigger a spare refresh. Relative age only orders detail checks.
 const preferred=j=>target(j)&&relativeDays(j.postedOn)<7
 const candidates=items.filter(j=>{
  const age=relativeDays(j.postedOn)
  if(age===null||age>=8)return false
  const families=jobFamilies(j.title)
  return unresolved(j)?families.some(role=>role!=='Software Engineer'):families.length>0
 })
 candidates.sort((a,b)=>Number(unresolved(a))-Number(unresolved(b))||
  Number(preferred(b))-Number(preferred(a))||rank(a)-rank(b)||
  relativeDays(a.postedOn)-relativeDays(b.postedOn))
 const closed=new Set()
 const detailSignal=AbortSignal.timeout(7500)
 const inspect=async item=>{
  const path=item.publicUrl.slice((origin+'/'+site).length)
  const r=await request(origin+'/wday/cxs/'+tenant+'/'+site+path,{redirect:'manual',signal:detailSignal})
  if(r.status===429){limited=true;return}
  if(!r.ok||r.redirected)return
  const info=(await r.json()).jobPostingInfo
  if(info?.jobReqId===item.id&&info.externalUrl===item.publicUrl&&info.title===item.title&&
    (info.canApply===false||info.posted===false))closed.add(item.id)
  item.first_published=workdayDay(item,info,now)
  if(unresolved(item)&&item.first_published&&typeof info.location==='string'){
   const name=info.location.trim()
   if(name.length<=200&&locationOK(name)&&!locationCount(name))item.location={name}
  }
 }
 for(const item of candidates.slice(0,2)){
  if(limited||detailSignal.aborted)break
  await inspect(item).catch(()=>{})
 }
 const active=Object.assign(items.filter(j=>!closed.has(j.id)&&!unresolved(j)),{partial:true})
 // Missing rows on a partial page are not closures. Carry only the identities
 // explicitly withdrawn by the matching detail into the board transaction.
 if(closed.size)Object.defineProperty(active,'workdayClosures',{value:items.filter(j=>closed.has(j.id))})
 return active
}
async function workdayPage(board,request,searchText,signal=AbortSignal.timeout(12000)){
 const {origin,tenant,site}=workdayRoot(board)
 const res=await request(origin+'/wday/cxs/'+tenant+'/'+site+'/jobs',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({appliedFacets:{},limit:20,offset:0,searchText}),redirect:'manual',signal})
 if(!res.ok)throw Error('Workday '+res.status)
 const doc=await res.json()
 if(!Array.isArray(doc.jobPostings)||!Number.isInteger(doc.total))throw Error('Incomplete search')
 const items=[]
 for(const j of doc.jobPostings){
  const path=j.externalPath||'',id=j.bulletFields?.[0]||path.split('_').pop(),name=j.locationsText||''
  if(!/^\/job\/[\w.%,+()~-]+\/[\w.%,+()~-]+$/.test(path)||/\.\.|%2f|%5c|%25/i.test(path)||!/^[\w-]{1,100}$/.test(id)||typeof j.title!=='string'||!j.title||typeof name!=='string'||(!locationOK(name)&&!locationCount(name)))continue
  if(/Posted 30\+ Days Ago/i.test(j.postedOn||''))continue
  items.push({id,title:j.title,location:{name},postedOn:j.postedOn,publicUrl:origin+'/'+site+path,first_published:null,requisition_id:id})
 }
 return Object.assign(items,{partial:true,more:doc.total>doc.jobPostings.length})
}
async function smart(board,read){
 const slug=upstreamSlug(board),rows=[],seen=new Set()
 for(let offset=0;offset<1000;offset+=100){
  const d=await read('https://api.smartrecruiters.com/v1/companies/'+slug+'/postings?limit=100&offset='+offset)
  if(!Number.isInteger(d.totalFound)||!Array.isArray(d.content)||d.content.length>100)throw Error('Incomplete feed')
  for(const j of d.content){
   if(seen.has(j.id)||!/^[1-9]\d{0,19}$/.test(j.id)||j.company?.identifier?.toLowerCase()!==slug.toLowerCase())throw Error('Unexpected SmartRecruiters row')
   seen.add(j.id)
   const l=j.location||{},name=usLocation(l.fullLocation||[l.city,l.region].filter(Boolean).join(', '),l.country,l.remote)
   if(!name||j.visibility!=='PUBLIC'||!j.name)continue
   rows.push({id:j.id,title:j.name,location:{name},first_published:j.releasedDate,requisition_id:j.refNumber,publicUrl:'https://jobs.smartrecruiters.com/'+slug+'/'+j.id})
  }
  if(seen.size===d.totalFound)return Object.assign(rows,{total:d.totalFound})
  if(d.content.length!==100)throw Error('Incomplete feed')
 }
 throw Error('Incomplete feed')
}
