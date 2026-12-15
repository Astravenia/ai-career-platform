import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
async function fixture(t){
 if(process.env.DESK_BUSINESS_D1==='1'){
  const {getPlatformProxy}=await import('wrangler')
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'focus-'))
  const configPath=join(dir,'wrangler.json')
  writeFileSync(configPath,JSON.stringify({name:'business-fixture',compatibility_date:'2026-01-01',d1_databases:[{binding:'DB',database_name:'fixture',database_id:'fixture'}]}))
  const proxy=await getPlatformProxy({configPath,persist:false})
  t.after(async()=>{await proxy.dispose();rmSync(dir,{recursive:true,force:true})})
  const schema=readFileSync('schema.sql','utf8').replace(/--[^\n]*/g,'')
  for(const stmt of schema.split(';'))if(stmt.trim())await proxy.env.DB.prepare(stmt).run()
  return proxy.env.DB
 }
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 t.after(()=>d.close())
 return {prepare:q=>{const s=d.prepare(q);return {bind:(...v)=>({run:()=>s.run(...v),first:()=>s.get(...v),all:async()=>({results:s.all(...v)})})}},
  batch:xs=>{d.exec('BEGIN');try{const r=xs.map(s=>s.run());d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}}
}

import {inventory} from '../src/inventory.mjs'
import {refresh} from '../src/queue.mjs'
import {storeBoard} from '../src/postings.mjs'
import {DAY} from '../public/freshness.mjs'
import {sources,provider,compatibleCompanies,upstreamSlug} from '../public/catalog.mjs'

test('Inventory keeps channel and small-board totals private, excludes stale evidence and bounds live reads',async t=>{
 const db=await fixture(t),now=Date.parse('2026-12-15T10:00:00Z')
 const key=Object.keys(sources).find(k=>provider(k)==='lever'&&compatibleCompanies.includes(sources[k]))
 const slug=upstreamSlug(key)
 const id='ab000000-0000-4000-b000-000000000012',url='https://jobs.lever.co/'+slug+'/'+id
 const title='Data & Analytics Engineer'
 const row={id,hostedUrl:url,applyUrl:url+'/apply',country:'US',categories:{location:'Seattle'},text:title,createdAt:now-1}
 const markup='<meta property="og:url" content="'+url+'"><a href="'+url+'/apply">Apply</a><script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':'JobPosting',title:'Data &amp; Analytics Engineer',datePosted:'2026-12-15T06:00:00Z'})+'</script>'
 let calls=0,closed=false
 const request=async link=>{
  if(link.startsWith('https://api.lever.co/'))return Response.json([row])
  assert.equal(link,url)
  calls++
  return new Response(closed?'Gone':markup,{status:closed?410:200,headers:{'Content-Type':'text/html'}})
 }
 assert.deepEqual((await inventory(db,now,true)).byChannel,{})
 await refresh(db,key,request,now)
 await refresh(db,key,request,now+1)
 assert.equal(calls,1)
 const jobs=[1,2].map(id=>({title:'Data Analyst',id,location:{name:'New York, NY'},first_published:new Date(now-id*DAY).toISOString()}))
 await storeBoard(db,'cloudflare',jobs,now,51)
 const report=await inventory(db,now+1,true)
 assert.deepEqual(report.titles24h,{dataAnalyst:0,dataScientist:0,businessAnalyst:0,operationsAnalyst:0})
 await db.prepare("UPDATE jobs SET title=? WHERE id=?").bind('Senior Data Analyst',key+':'+id).run()
 assert.equal((await inventory(db,now+1,true)).titles24h.dataAnalyst,1)
 assert.deepEqual(report.byChannel.lever,{boards:1,openings:1,dated:1,week:1,day:1})
 assert.deepEqual(report.byChannel.greenhouse,{boards:1,openings:2,dated:2,week:2,day:0})
 for(const k of ['openings','dated','week','day'])assert.equal(report[k],Object.values(report.byChannel).reduce((n,c)=>n+c[k],0))
 assert.equal(report.weekEmployers,2)
 assert.equal(report.smallBoardWeekEmployers,1)
 assert.ok(!JSON.stringify(report).includes(id)&&!JSON.stringify(report).includes(title)&&!JSON.stringify(report).includes(slug)&&!('byBoard' in report))
 closed=true
 await refresh(db,key,request,now+DAY)
 assert.equal(calls,2)
 const lost=await inventory(db,now+DAY,true)
 assert.deepEqual(lost.byChannel,{lever:{boards:1,openings:1,dated:0,week:0,day:0}})
 assert.equal(lost.dated,0)
 assert.equal(lost.weekEmployers,0)
 assert.equal(lost.smallBoardWeekEmployers,0)
})
