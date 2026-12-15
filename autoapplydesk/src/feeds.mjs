import {provider,uuidPattern,upstreamSlug} from '../public/catalog.mjs'
import {DAY,AUTO_DAYS} from '../public/freshness.mjs'
import {leverURL,verifyLeverDate} from './lever-date.mjs'
import {analystTitle} from '../public/duties.mjs'
import {boardJobs,locationOK} from '../public/match.mjs'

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
export async function fetchBoard(board,request=fetch){
  const kind=provider(board)
  const read=async url=>{
    const res=await request(url,{redirect:'manual',signal:AbortSignal.timeout(14000)})
    if(!res.ok) throw Error('HTTP '+res.status)
    return res.json()
  }
  if(kind==='workday')return workday(board,request)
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
        const byId=new Map(rows.map(r=>[r.id,r]))
        const relevant=new Set(boardJobs(board,items).map(r=>r.id))
        const todo=items.filter(j=>!j.first_published&&relevant.has(board+':'+j.id)&&leverURL(board,byId.get(j.id)))
        const now=Date.now()
        const hint=j=>{const t=byId.get(j.id).createdAt;return Number.isSafeInteger(t)&&t>0&&t<=now?t:0}
        const priority=j=>4*Number(hint(j)>now-AUTO_DAYS*DAY)+Number(!/\b(?:sr|senior|staff|manager|director|principal|lead)\b/i.test(j.title))*2+Number(analystTitle(j.title)||/\b(?:data analyst|data scientist|business analyst|machine learning engineer)\b/i.test(j.title))
        todo.sort((a,b)=>priority(b)-priority(a)||hint(b)-hint(a))
        // Bound work even on very large boards. Detail failure leaves the
        // complete listing intact and the corresponding date unverified.
        await Promise.all(todo.slice(0,2).map(async j=>{
          j.first_published=await verifyLeverDate(board,byId.get(j.id),request)
        }))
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
async function workday(board,request){
 const queries=['data','analyst','machine learning','software engineer','business intelligence','analytics']
 const minute=Math.floor(Date.now()/60000)
 const picked=[queries[0],queries[1+minute%(queries.length-1)]]
 const pages=await Promise.allSettled(picked.map(s=>workdayPage(board,request,s)))
 const good=pages.filter(p=>p.status==='fulfilled')
 if(!good.length)throw Error('Workday unavailable')
 return Object.assign([...new Map(good.flatMap(p=>p.value).map(x=>[x.id,x])).values()],{partial:true})
}
async function workdayPage(board,request,searchText){
 const {origin,tenant,site}=workdayRoot(board)
 const res=await request(origin+'/wday/cxs/'+tenant+'/'+site+'/jobs',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({appliedFacets:{},limit:20,offset:0,searchText}),redirect:'manual',signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error('Workday '+res.status)
 const doc=await res.json()
 if(!Array.isArray(doc.jobPostings)||!Number.isInteger(doc.total))throw Error('Incomplete search')
 const items=[],ids=new Set()
 for(const j of doc.jobPostings){
  const path=j.externalPath||'',id=j.bulletFields?.[0]||path.split('_').pop(),name=j.locationsText||''
  if(!/^\/job\/[\w.%,+()~-]+\/[\w.%,+()~-]+$/.test(path)||/\.\.|%2f|%5c/i.test(path)||!/^[\w-]{1,100}$/.test(id)||ids.has(id)||!j.title||!locationOK(name))continue
  if(/Posted 30\+ Days Ago/i.test(j.postedOn||''))continue
  ids.add(id)
  items.push({id,title:j.title,location:{name},publicUrl:origin+'/'+site+path,first_published:null,requisition_id:id})
 }
 return Object.assign(items,{partial:true})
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
