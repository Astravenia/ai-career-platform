import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sources,provider,upstreamSlug,compatibleCompanies} from '../public/catalog.mjs'
import {DAY,eligible,sourceDate,dateLabel} from '../public/freshness.mjs'
import {publicationFromHTML,verifyLeverDate} from '../src/lever-date.mjs'
import {fetchBoard} from '../src/feeds.mjs'
import {hostedPlan} from '../src/hosted.mjs'
import {enrich} from '../src/postings.mjs'

const k=Object.keys(sources).find(b=>provider(b)==='lever'&&compatibleCompanies.includes(sources[b]))
function row(n){
 const id='01000000-0000-4000-b000-'+String(n).padStart(12,'0')
 const hostedUrl='https://jobs.lever.co/'+upstreamSlug(k)+'/'+id
 return {id,hostedUrl,applyUrl:hostedUrl+'/apply',text:'Data Analyst',country:'US',categories:{location:'Seattle'},createdAt:Date.now()-n*1000,descriptionPlain:'Analyze data with SQL.'}
}
const first=row(1),u=first.hostedUrl,title=first.text
const markup=(url,day,extra={})=>'<meta property="og:url" content="'+url+'" /><a href="'+url+'/apply">Apply</a><script type="application/ld+json">'+JSON.stringify({'@context':'http://schema.org','@type':'JobPosting',title,datePosted:day,...extra})+'</script>'
const html=body=>new Response(body,{headers:{'content-type':'text/html; charset=UTF-8'}})
const now=Date.parse('2026-12-15T08:00:00Z')
test('Lever date-only conservatively expires at the earliest worldwide seven-day cutoff',()=>{
 const get=day=>publicationFromHTML(markup(u,day),u,title,now)
 const posted=sourceDate(get('2026-12-09'),now)
 assert.equal(posted,Date.parse('2026-12-08T10:00:00Z'))
 const job={url:u,dated:1,published:posted}
 assert.equal(eligible(job,posted+7*DAY-1),true)
 assert.equal(eligible(job,posted+7*DAY),false)
 assert.equal(dateLabel(job,now),'Verified within 7 days')
 for(const day of ['2026-12-16','2026-12-15T10:00:00Z','2026-02-30','yesterday',null,now])assert.equal(get(day),null)
 assert.equal(get('2026-12-15T07:12:03Z'),'2026-12-15T07:12:03Z')
})
test('Lever rejects cross-opening links, conflicting documents and missing publication data',async()=>{
 const good=markup(u,'2026-12-14')
 for(const extra of [{title:'Another role'},{'@type':'Article'},{url:row(2).hostedUrl},{datePosted:undefined,dateModified:'2026-12-15'}]){
  assert.equal(publicationFromHTML(markup(u,'2026-12-14',extra),u,title,now),null)
 }
 for(const invalid of [good+good,good.replace(u,row(2).hostedUrl),good.replace('/apply','/other'),good.replace('JobPosting','')]){
  assert.equal(publicationFromHTML(invalid,u,title,now),null)
 }
 let count=0
 for(const change of [{hostedUrl:'https://example.org'},{applyUrl:u+'/apply?q=1'},{id:row(2).id}]){
  assert.equal(await verifyLeverDate(k,{...first,...change},async()=>{count++;return html(good)},now),null)
 }
 assert.equal(count,0)
 for(const response of [html('x'.repeat(1200001)+good),Response.redirect(u),new Response(good),new Response(null,{status:429})]){
  assert.equal(await verifyLeverDate(k,first,async()=>response,now),null)
 }
})
test('Two detail reads maximum per Lever board, no guessed dates and no lost rows on failure',async()=>{
 const rows=Array.from({length:5},(_,i)=>row(i+1)).reverse()
 const oldest=rows[0]
 oldest.text='Software Engineer'
 oldest.createdAt=Date.now()-12*DAY
 const visited=[]
 const jobs=await fetchBoard(k,async(url,opts)=>{
  assert.equal(opts.redirect,'manual')
  if(url.startsWith('https://api.lever.co/'))return Response.json(rows)
  visited.push(url)
  if(url!==u)throw Error('timeout')
  return html(markup(url,'2026-12-14'))
 })
 assert.equal(jobs.total,5)
 assert.equal(jobs.length,5)
 assert.deepEqual(visited,[u,row(2).hostedUrl])
 assert.equal(enrich(k,jobs,now).filter(j=>j.dated).length,1)
 assert.ok(!jobs.some(x=>x.publicUrl!==u&&x.first_published))
})
test('Hosted preflight rechecks the exact Lever page, cannot reuse a vanished date',async()=>{
 const job={job:k+':'+first.id,company:sources[k],title,location:'Seattle · United States',url:u}
 const p={first:'Test',last:'Pilot',phone:'2065550100',email:'test@example.org',roles:['Data Analyst'],level:'graduate',work:'yes',sponsor:'yes'}
 const day=new Date(Date.now()-DAY).toISOString().slice(0,10)
 const run=body=>hostedPlan(job,p,async url=>url===u?html(body):Response.json(first))
 assert.ok(sourceDate((await run(markup(u,day))).source.first_published))
 assert.equal((await run('<html>closed</html>')).source.first_published,null)
})
