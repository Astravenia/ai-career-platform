import {provider,upstreamSlug,uuidPattern} from '../public/catalog.mjs'
import {boardJobs} from '../public/match.mjs'
import {analystTitle} from '../public/duties.mjs'
import {sourceDate,DAY,AUTO_DAYS,MAX_DAYS} from '../public/freshness.mjs'

// A public Lever list may supply only createdAt. It can order a limited
// look-up budget, but it cannot prove when an opening was advertised.
export function leverURL(board,row){
 if(provider(board)!=='lever'||!uuidPattern.test(row.id)||!/^[A-Za-z0-9_-]+$/.test(upstreamSlug(board)))return null
 const url=row.hostedUrl
 if(typeof url!=='string'||!/^https:\/\/jobs\.lever\.co\/[A-Za-z0-9_-]+\/[a-f0-9-]+$/i.test(url))return null
 if(url.toLowerCase()!=='https://jobs.lever.co/'+upstreamSlug(board).toLowerCase()+'/'+row.id.toLowerCase()||row.applyUrl!==url+'/apply')return null
 return url
}

// Lever can encode ampersands in the structured title. Decode that single
// entity only, after validating the employer URL and the posting identity.
const titleMatches=(a,b)=>a.trim()===b.trim()||a.trim().replace(/&amp;/g,'&')===b.trim()
export function publicationFromHTML(html,url,title,now,state=null){
 const meta=[...html.matchAll(/<meta\s+property="og:url"\s+content="([^"]+)"\s*\/?>/gi)]
 const scripts=[...html.matchAll(/<script\s+type="application\/ld\+json"\s*>([\s\S]*?)<\/script>/gi)]
 if(meta.length!==1||meta[0][1]!==url||scripts.length!==1||!html.includes('href="'+url+'/apply"'))return null
 let doc
 try{doc=JSON.parse(scripts[0][1])}catch{return null}
 if(doc?.['@type']!=='JobPosting'||!/^https?:\/\/schema\.org\/?$/.test(doc['@context'])||typeof doc.title!=='string'||!titleMatches(doc.title,title)||doc.url!=null&&doc.url!==url)return null
 // If the employer supplies an end date, fail closed on an expired or
 // ambiguous cutoff. Date-only values use the earliest possible midnight.
 if(doc.validThrough!=null){
  const end=doc.validThrough
  if(typeof end!=='string')return null
  const limit=sourceDate(/^\d{4}-\d\d-\d\d$/.test(end)?end+'T00:00:00+14:00':end,Number.MAX_SAFE_INTEGER)
  if(!limit||limit<=now)return null
 }
 // Only a matching, live document can establish that a date is absent.
 if(state&&doc.datePosted==null)state.undated=true
 const day=doc.datePosted
 if(typeof day!=='string')return null
 if(!/^\d{4}-\d\d-\d\d$/.test(day))return sourceDate(day,now)?day:null
 // Use the earliest instant possible worldwide for a published calendar
 // date. This can drop borderline jobs but never extends the seven-day window.
 if(day>new Date(now).toISOString().slice(0,10))return null
 const lower=day+'T00:00:00+14:00'
 return sourceDate(lower,now)?lower:null
}

export async function verifyLeverDate(board,row,request,now=Date.now(),state=null){
 const url=leverURL(board,row)
 if(!url)return null
 try{
  const res=await request(url,{redirect:'manual',signal:AbortSignal.timeout(6500)})
  if(res.status!==200||res.redirected||res.url&&res.url!==url||!/^text\/html\b/i.test(res.headers.get('content-type')||'')||!res.body)return null
  const reader=res.body.getReader(),decoder=new TextDecoder()
  let size=0,html=''
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>1200000){await reader.cancel();return null}
   html+=decoder.decode(value,{stream:true})
  }
  return publicationFromHTML(html+decoder.decode(),url,row.text,now,state)
 }catch{return null}
}

// Keep public lookup history with the same complete board snapshot. A
// disappeared vacancy, changed identity or different snapshot invalidates it.
const cacheKey=board=>'lever-dates:'+board
const maxEntries=128
export async function leverHistory(db,board,now){
 const stored=await db.prepare("SELECT d.detail FROM diagnostics d JOIN meta m ON m.k=? AND m.v=d.stamp WHERE d.id=? AND d.kind='lever-dates' AND d.stamp<=? AND d.stamp>?")
  .bind(board,cacheKey(board),now,now-7*DAY).first()
 if(!stored)return []
 try{
  const rows=JSON.parse(stored.detail)
  return Array.isArray(rows)&&rows.length<=maxEntries?rows:[]
 }catch{return []}
}
export function saveLeverHistory(db,board,items,now){
 if(!items.leverHistory||items.partial||provider(board)!=='lever')return null
 return db.prepare("INSERT INTO diagnostics(id,kind,stamp,detail) SELECT ?,'lever-dates',?,? WHERE (SELECT v FROM meta WHERE k=?)=? ON CONFLICT(id) DO UPDATE SET stamp=excluded.stamp,detail=excluded.detail WHERE excluded.stamp>=diagnostics.stamp")
  .bind(cacheKey(board),now,JSON.stringify(items.leverHistory),board,now)
}

export async function dateLeverRows(board,items,raw,request,history,now){
 const byId=new Map(raw.map(r=>[r.id,r]))
 const relevant=new Set(boardJobs(board,items).map(r=>r.id))
 const old=new Map(history.filter(x=>x&&typeof x.id==='string').map(x=>[x.id,x]))
 const keep=[],due=[]
 for(const j of items){
  if(j.first_published||!relevant.has(board+':'+j.id))continue
  const row=byId.get(j.id),url=leverURL(board,row)
  if(!url||url!==j.publicUrl)continue
  const key={id:j.id,title:j.title,loc:j.location.name,url}
  const last=old.get(j.id)
  const same=last&&last.title===key.title&&last.loc===key.loc&&last.url===url&&
   Number.isSafeInteger(last.checked)&&last.checked<=now&&last.checked>now-7*DAY
  const checked=same?last.checked:0
  const published=same&&sourceDate(last.date,checked)
  if(published&&checked>now-DAY){
   j.first_published=last.date
   keep.push(last)
   continue
  }
  // The store pins the earliest publication. A matching posting already
  // outside discovery cannot become visible by rechecking a newer date.
  // Preserve the original check time for rotation only, never as fresh proof.
  if(published&&published<=now-MAX_DAYS*DAY){keep.push(last);continue}
  // A transient failure gets a short cooldown but cannot grant eligibility.
  if(same&&!published&&checked>now-3600000){keep.push(last);continue}
  const hint=Number.isSafeInteger(row.createdAt)&&row.createdAt>0&&row.createdAt<=now?row.createdAt:0
  const junior=!/\b(?:sr|senior|staff|manager|director|principal|lead)\b/i.test(j.title)
  const data=analystTitle(j.title)||/\b(?:data analyst|data scientist|business analyst|machine learning engineer)\b/i.test(j.title)
  // Spend scarce detail reads on likely recent openings. A creation
  // hint only orders requests and never supplies a publication date.
  const band=hint>now-DAY?0:hint>now-AUTO_DAYS*DAY?1:hint>now-MAX_DAYS*DAY?2:3
  const priority=2*Number(junior)+Number(data)
  due.push({j,key,row,checked,band,priority,hint})
 }
 // New candidates first. Rotate expired results and failed attempts by age
 // instead of allowing a high-ranked broken page to use every slot.
 due.sort((a,b)=>a.checked-b.checked||a.band-b.band||b.priority-a.priority||b.hint-a.hint||a.j.id.localeCompare(b.j.id))
 const updates=await Promise.all(due.slice(0,2).map(async ({j,key,row})=>{
  j.first_published=await verifyLeverDate(board,row,request,now)
  return {...key,checked:now,date:j.first_published}
 }))
 // Preserve the last attempt for ordering only. Expired evidence is never
 // copied onto unvisited jobs, even if an older date is retained in storage.
 for(const x of due.slice(2))if(x.checked)keep.push({...x.key,checked:x.checked,date:null})
 const next=[...updates,...keep.sort((a,b)=>b.checked-a.checked)].filter(x=>x.title.length<=180&&x.loc.length<=200&&x.url.length<=250).slice(0,maxEntries)
 if(next.length||history.length)Object.defineProperty(items,'leverHistory',{value:next})
}
