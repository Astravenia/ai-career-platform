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
import {duties,analystTitle} from '../public/duties.mjs'
import {rank} from '../public/match.mjs'
import {reviewSummary} from '../public/report.mjs'
import {DAY} from '../public/freshness.mjs'
import {storeBoard,recommendations} from '../src/postings.mjs'
import {enrichRecent} from '../src/supply.mjs'
import {hostedPlan} from '../src/hosted.mjs'
import {sources} from '../public/catalog.mjs'
const title='Business Analyst'
const p={roles:['Data Analyst'],level:'graduate',work:'yes',sponsor:'yes',filters:{analystDuties:true}}
const text='· Own weekly sales reporting · Build and maintain dashboards to monitor store performance · Excel, PivotTables and formulas'
test('Business evidence needs an assigned task and adequate tools, even in a dual-role search',()=>{
 const row={title,company:'Example',location:'Boston'}
 assert.equal(duties(title,text),'Excel + dashboards + reporting')
 assert.equal(duties('Junior Business Analyst','<li>Build dashboards in Tableau.</li>'),'BI + dashboards')
 assert.equal(duties(title,'You will analyze customer data using SQL.'),'SQL + analysis')
 assert.ok(rank({...row,evidence:duties(title,text)},p).dutyMatch)
 assert.equal(rank({...row,evidence:duties(title,text)},{...p,filters:{}}),null)
 assert.ok(rank(row,{...p,roles:['Business Analyst']}))
 assert.equal(rank(row,{...p,roles:['Data Analyst','Business Analyst']}),null)
 for(const t of ['Senior Business Analyst','Business Analyst - Security','Business Systems Analyst','Lead Business Analyst','IT Business Analyst','Business Analyst Intern'])assert.equal(analystTitle(t),false,t)
 for(const x of ['','SQL. Discuss requirements.','Our clients build dashboards in Tableau.','No SQL required. Analyze data.','Do not build dashboards in Tableau.','Excel and Pivot Tables. Build dashboards.','You will not analyze data with SQL.','SQL. Experience building dashboards preferred.','Reporting and Power BI.','Excel and PivotTables. Prepare sales reports.'])assert.equal(duties(title,x),'',x)
})
test('Preparation summary distinguishes incomplete profile, unknown fields and optional blanks without exporting values',()=>{
 const fields=[{source:'profile',value:'No'},{source:'profile',name:'resume',value:'resume.pdf',required:true},{source:'answer',required:true,notice:'employer'},{source:'profile',value:'',required:true},{source:'answer',required:false}]
 assert.deepEqual(reviewSummary(fields,false),{prepared:1,missing:2,review:1})
 assert.deepEqual(reviewSummary(fields,true),{prepared:2,missing:1,review:1})
})
test('An employer removing duties invalidates cached evidence at hosted preflight',async()=>{
 const id='11111111-1111-4111-8111-111111111111',url='https://jobs.ashbyhq.com/zuru/'+id
 const j={job:'zuru:'+id,company:sources.zuru,url,title,location:'Boston, MA',evidence:'cached'}
 const read=descriptionPlain=>async()=>Response.json({jobs:[{id,title,isListed:true,jobUrl:url,applyUrl:url+'/application',location:j.location,descriptionPlain}]})
 await hostedPlan(j,p,read(text))
 await assert.rejects(hostedPlan(j,p,read('Manage a calendar.')),/changed/)
})
test('Two cities produce one timely result, a skip remains private and old jobs never enter enrichment',async t=>{
 const db=await fixture(t),now=Date.now()
 const work=(id,city,age)=>({id,title,location:{name:city},first_published:new Date(now-age).toISOString()})
 await storeBoard(db,'cloudflare',[work(101,'Seattle',3000),work(102,'Boston',5000)],now)
 await storeBoard(db,'figma',[work(103,'Seattle',7*DAY)],now)
 const seen=[]
 const read=async j=>{seen.push(j.id);return text}
 await enrichRecent(db,now,read)
 await enrichRecent(db,now+1,read)
 assert.deepEqual(seen.sort(),['cloudflare:101','cloudflare:102'])
 const results=id=>recommendations(db,{id,prefs:JSON.stringify(p),current_pdf:'fixture'},[],now+2)
 assert.equal((await results('u')).length,1)
 assert.ok((await results('u'))[0].timely)
 await db.prepare("INSERT INTO accounts(id,login_hash,created) VALUES('u','test',?)").bind(now).run()
 await db.prepare("INSERT INTO recommendation_views VALUES('u','cloudflare:102',?,1)").bind(now).run()
 assert.equal((await results('u')).length,0)
 assert.equal((await results('v')).length,1)
})
