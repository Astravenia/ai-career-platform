import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {planBoards,standbyBoards,refillBoards,dueBoards,budgetRotation,rotation} from '../src/queue.mjs'
import {sources,smallBoard,compatibleCompanies as companies} from '../public/catalog.mjs'

const minute=29955634,at=minute*60000,hour=3600000
const plan=planBoards(minute,companies)
const extra=standbyBoards(minute,companies,plan)
const stamp=(k,age)=>({k,v:at-age*hour})

test('Only recent focused successes yield to cold small boards from the selected list',()=>{
 assert.ok(extra.length>=3)
 const allowed=[...companies.slice(0,8),sources[extra[0]]]
 const filtered=standbyBoards(minute,allowed,plan)
 assert.ok(filtered.includes(extra[0]))
 assert.ok(filtered.every(k=>allowed.includes(sources[k])&&smallBoard(k)))
 assert.deepEqual(standbyBoards(minute,allowed.slice(-6),plan),[])
 const [a,b,c]=extra
 const stamps=[stamp(plan[0],2),stamp(plan[12],2),stamp(plan[13],6),stamp(plan[14],3),
  stamp('fail-'+plan[14],1),stamp(a,7.99),stamp('fail-'+b,22),stamp(c,8)]
 const expected=plan.slice()
 expected[12]=c
 assert.deepEqual(refillBoards(plan,[a,b,c],stamps,at),expected)
 assert.deepEqual(refillBoards(plan,extra,[],at),plan)
 assert.equal(refillBoards(plan,[a,b,c],[stamp(plan[12],1),stamp(a,14)],at)[12],b)
 assert.equal(refillBoards(plan,[a],[stamp(plan[12],1),stamp('fail-'+a,24)],at)[12],a)
 assert.deepEqual(refillBoards(plan,[],[stamp(plan[12],0.5)],at),plan.filter(k=>k!==plan[12]))
})
test('The one-hour cooldown, broad rotation and 18-board ceiling hold over a full sweep',()=>{
 const seen=new Set(),all=new Set(companies)
 for(let m=minute;m<minute+Math.ceil(Object.keys(sources).length/12);m++){
  const boards=planBoards(m,companies)
  const pool=standbyBoards(m,companies,boards)
  assert.ok(pool.length<=12&&pool.every(k=>!boards.includes(k)&&smallBoard(k)&&all.has(sources[k])))
  const queue=refillBoards(boards,pool,boards.slice(12).map(k=>stamp(k,0.5)),at)
  assert.deepEqual(queue.slice(0,12),boards.slice(0,12))
  assert.ok(queue.length<=18&&new Set(queue).size===queue.length)
  assert.ok(!queue.some(k=>boards.slice(12).includes(k)))
  for(const k of queue)seen.add(k)
 }
 assert.equal(seen.size,Object.keys(sources).length)
})
test('Database planner respects active revision, grant scope, failure cooldown and scan modes',async t=>{
 let db
 if(process.env.DESK_COVERAGE_D1==='1'){
  const {getPlatformProxy}=await import('wrangler')
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'coverage-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const configPath=join(dir,'wrangler.json')
  writeFileSync(configPath,JSON.stringify({name:'coverage-fixture',compatibility_date:'2026-01-01',d1_databases:[{binding:'DB',database_name:'fixture',database_id:'fixture'}]}))
  const proxy=await getPlatformProxy({configPath,persist:false})
  t.after(()=>proxy.dispose())
  db=proxy.env.DB
 }else{
  const d=new DatabaseSync(':memory:')
  t.after(()=>d.close())
  db={prepare:q=>{const s=d.prepare(q);return {bind:(...v)=>({run:()=>s.run(...v),first:()=>s.get(...v),all:()=>({results:s.all(...v)})})}}}
 }
 const run=(q,...v)=>db.prepare(q).bind(...v).run()
 const schema=readFileSync('schema.sql','utf8').replace(/--[^\n]*/g,'')
 for(const stmt of schema.split(';'))if(stmt.trim())await run(stmt)
 const env={DB:db,TASKS:{}}
 await run("INSERT INTO accounts(id,login_hash,created,revision,current_pdf,enabled) VALUES('u','hash',0,1,'x',1)")
 await run("INSERT INTO permits VALUES('u',1,'x',?,?,?,20)",JSON.stringify(companies),at-1,at+60000)
 await run("INSERT INTO meta VALUES(?,?),(?,?)",plan[12],at-2*hour,'fail-'+extra[0],at-1)
 const expected=plan.slice()
 expected[12]=extra[1]
 assert.deepEqual(await dueBoards(env,minute,at),expected)
 assert.deepEqual(await dueBoards({DB:db},minute,at),budgetRotation(minute))
 assert.deepEqual(await dueBoards({...env,HIGH_CAPACITY:'1'},minute,at),rotation(minute))
 assert.deepEqual(await dueBoards(env,minute,at+60000),planBoards(minute))
 await run("UPDATE accounts SET revision=2 WHERE id='u'")
 assert.deepEqual(await dueBoards(env,minute,at),planBoards(minute))
})
