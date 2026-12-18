import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {indexHot,hotBoards,target} from '../src/supply.mjs'
import {storeBoard} from '../src/postings.mjs'
import {jobFamilies} from '../public/discovery.mjs'
import {DAY} from '../public/freshness.mjs'
const hour=3600000
async function fixture(t){
 if(process.env.DESK_FOCUS_D1==='1'){
  const {getPlatformProxy}=await import('wrangler')
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'focus-'))
  const configPath=join(dir,'wrangler.json')
  writeFileSync(configPath,JSON.stringify({name:'focus-fixture',compatibility_date:'2026-01-01',d1_databases:[{binding:'DB',database_name:'fixture',database_id:'fixture'}]}))
  const proxy=await getPlatformProxy({configPath,persist:false})
  t.after(async()=>{await proxy.dispose();rmSync(dir,{recursive:true,force:true})})
  const schema=readFileSync('schema.sql','utf8').replace(/--[^\n]*/g,'')
  for(const stmt of schema.split(';'))if(stmt.trim())await proxy.env.DB.prepare(stmt).run()
  return proxy.env.DB
 }
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 t.after(()=>d.close())
 return {prepare:q=>{const s=d.prepare(q);return {bind:(...v)=>({run:()=>s.run(...v),first:()=>s.get(...v),all:()=>({results:s.all(...v)})})}},
  batch:xs=>{d.exec('BEGIN');try{const r=xs.map(s=>s.run());d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}}
}
test('Additional priority refresh excludes clear senior, internship and unrelated analyst titles',()=>{
 const negative=['Analytics Engineer - Assistant Vice President','Data Analytics Engineer - Vice President','Home Care & Cleaning Lab Product Analyst','Security Operations Analyst II','Senior Data Analyst','Data Analytics Co-op','SVP Business Intelligence','Machine Learning Engineer Interns']
 for(const title of negative)assert.equal(target({title}),false,title)
 // These titles continue to be indexed in ordinary discovery.
 assert.ok(jobFamilies('Security Operations Analyst II').includes('Data Analyst'))
 for(const title of ['Data Analyst','Operations Analyst','Business Process Analyst','Consumer Insights Analyst','Analytics Engineer - Associate','Machine Learning Platform Engineer','Data Analytics Engineer','Cybersecurity Data Analyst','Laboratory Data Scientist']){
  assert.equal(target({title}),true,title)
 }
})
test('Focus reconciliation removes withdrawn, unverified, changed, expired and future observations without resetting retained attempts',async t=>{
 const db=await fixture(t),now=Date.now(),at=now+2*hour
 const all=async()=> (await db.prepare('SELECT board,newest,attempted FROM focus22 ORDER BY board').bind().all()).results
 const row=(id,title='Data Analyst')=>({id,title,location:{name:'Seattle, WA'},first_published:new Date(now-3*hour).toISOString()})
 const original=['figma','cloudflare','reddit','affirm','coinbase','discord']
 for(const [i,k] of original.entries())await storeBoard(db,k,[row(i+10)],now-2*hour,1)
 await indexHot(db,now)
 assert.equal((await all()).length,6)
 assert.equal((await hotBoards(db,now)).length,6)
 const keep=(await all()).find(x=>x.board==='figma')
 await storeBoard(db,'cloudflare',[],at,0)
 await db.prepare("UPDATE posting_meta SET dated=0 WHERE id='reddit:12'").bind().run()
 await storeBoard(db,'affirm',[row(13,'Data Analyst - Vice President')],at,1)
 await db.prepare("UPDATE jobs SET seen=? WHERE id='coinbase:14'").bind(at-DAY).run()
 await db.prepare("UPDATE jobs SET seen=? WHERE id='discord:15'").bind(at+1).run()
 await db.prepare("UPDATE meta SET v=? WHERE k='discord'").bind(at+1).run()
 await indexHot(db,at)
 assert.deepEqual((await all()).map(x=>({...x})),[{...keep}])
 assert.deepEqual(await hotBoards(db,at),['figma'])
 // A late, older rebuild must not overwrite the current focus set or stamp.
 await storeBoard(db,'opentable',[row(19)],at,1)
 await indexHot(db,at+1)
 assert.deepEqual((await all()).map(x=>x.board),['discord','figma','opentable'])
 await indexHot(db,now)
 assert.deepEqual((await all()).map(x=>x.board),['discord','figma','opentable'])
 assert.equal((await db.prepare("SELECT v FROM meta WHERE k='focus22-at'").bind().first()).v,at+1)
 // An eligible source with a successful recent scan cannot be selected early.
 assert.deepEqual(await hotBoards(db,at+1),[])
})
