import {provider,upstreamSlug,uuidPattern} from '../public/catalog.mjs'
import {sourceDate} from '../public/freshness.mjs'

// A public Lever list may supply only createdAt. It can order a limited
// look-up budget, but it cannot prove when an opening was advertised.
export function leverURL(board,row){
 if(provider(board)!=='lever'||!uuidPattern.test(row.id)||!/^[A-Za-z0-9_-]+$/.test(upstreamSlug(board)))return null
 const url=row.hostedUrl
 if(typeof url!=='string'||!/^https:\/\/jobs\.lever\.co\/[A-Za-z0-9_-]+\/[a-f0-9-]+$/i.test(url))return null
 if(url.toLowerCase()!=='https://jobs.lever.co/'+upstreamSlug(board).toLowerCase()+'/'+row.id.toLowerCase()||row.applyUrl!==url+'/apply')return null
 return url
}

export function publicationFromHTML(html,url,title,now){
 const meta=[...html.matchAll(/<meta\s+property="og:url"\s+content="([^"]+)"\s*\/?>/gi)]
 const scripts=[...html.matchAll(/<script\s+type="application\/ld\+json"\s*>([\s\S]*?)<\/script>/gi)]
 if(meta.length!==1||meta[0][1]!==url||scripts.length!==1||!html.includes('href="'+url+'/apply"'))return null
 let doc
 try{doc=JSON.parse(scripts[0][1])}catch{return null}
 if(doc?.['@type']!=='JobPosting'||!/^https?:\/\/schema\.org\/?$/.test(doc['@context'])||typeof doc.title!=='string'||doc.title.trim()!==title.trim()||doc.url!=null&&doc.url!==url)return null
 const day=doc.datePosted
 if(typeof day!=='string')return null
 if(!/^\d{4}-\d\d-\d\d$/.test(day))return sourceDate(day,now)?day:null
 // Use the earliest instant possible worldwide for a published calendar
 // date. This can drop borderline jobs but never extends the seven-day window.
 if(day>new Date(now).toISOString().slice(0,10))return null
 const lower=day+'T00:00:00+14:00'
 return sourceDate(lower,now)?lower:null
}

export async function verifyLeverDate(board,row,request,now=Date.now()){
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
  return publicationFromHTML(html+decoder.decode(),url,row.text,now)
 }catch{return null}
}
