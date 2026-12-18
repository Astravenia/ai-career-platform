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
async function fixture(t){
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
 return {db,run}
}
test('Database planner respects active revision, grant scope, failure cooldown and scan modes',async t=>{
 const {db,run}=await fixture(t)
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

test('Volume ranks only eligible small boards in the same lookahead window',async()=>{
 const {boardInfo}=await import('../public/catalog.mjs')
 const n=Object.keys(sources).length
 const ring=Array.from({length:Math.ceil(n/12)},(_,m)=>planBoards(m).slice(0,12)).flat().slice(0,n)
 const supported=new Set(companies)
 let changes=0,stableTies=0
 for(let m=minute;m<minute+100;m++){
  const planned=planBoards(m,companies)
  const pool=standbyBoards(m,companies,planned)
  const original=Array.from({length:12},(_,i)=>ring[(m*12+Math.floor(n/(i<6?2:i<10?4:8))+i)%n])
  const allowed=k=>!planned.includes(k)&&smallBoard(k)&&supported.has(sources[k])
  const size=k=>boardInfo(k)[3]
  assert.deepEqual(new Set(pool),new Set(original.filter(allowed)))
  let index=0
  for(const segment of [original.slice(0,6),original.slice(6,10),original.slice(10)]){
   const before=segment.filter(allowed)
   const after=pool.slice(index,index+before.length)
   index+=before.length
   assert.deepEqual(new Set(after),new Set(before))
   if(after[0]!==before[0])changes++
   for(let j=1;j<after.length;j++){
    assert.ok(size(after[j-1])>=size(after[j]))
    if(size(after[j-1])===size(after[j])){
     assert.ok(before.indexOf(after[j-1])<before.indexOf(after[j]))
     stableTies++
    }
   }
  }
 }
 assert.ok(changes>0&&stableTies>0)
})
test('Standby ranking cannot override exclusions, unseen-first priority or cooldowns',()=>{
 const smaller=extra.at(-1)
 const without=companies.filter(name=>name!==sources[extra[0]])
 assert.deepEqual(standbyBoards(minute,without,plan),extra.slice(1))
 const slots=[stamp(plan[12],1.5),...extra.slice(0,-1).map(k=>stamp(k,9))]
 assert.equal(refillBoards(plan,extra,slots,at)[12],smaller)
 assert.equal(refillBoards(plan,extra,[...slots,stamp('fail-'+smaller,1)],at)[12],extra[0])
 assert.deepEqual(refillBoards(plan,extra,[stamp(plan[12],2),...extra.map(k=>stamp(k,3))],at),plan)
})

test('Inventory counts unique employers, verified dates and reported sizes on strict boundaries',async t=>{
 const {inventory}=await import('../src/inventory.mjs')
 const {db,run}=await fixture(t)
 const totals=()=>inventory(db,at)
 assert.deepEqual({...await totals()},{openings:0,employers:0,week:0,day:0,dated:0,synced:null,
   weekEmployers:0,dayEmployers:0,smallBoardEmployers:0,smallBoardDayEmployers:0,smallBoardWeekEmployers:0})
 const add=async(k,n,age,valid=1,seen=at)=>{
  const id=k+':'+n,name=k==='alt'?'a':k
  await run("INSERT INTO jobs VALUES(?,?,'Test','US','https://example.org',?)",id,name,seen)
  await run("INSERT INTO posting_meta(id,company,fingerprint,published,first_seen,last_seen,dated) VALUES(?,?,'',?,?,?,?)",id,name,age===null?null:at-age*hour,seen,seen,valid)
 }
 await run("INSERT INTO meta VALUES('size:a',1),('size:b',50),('size:c',51),('size:d',0)")
 await add('a',1,0)
 await add('alt',1,1)
 await add('alt',2,2)
 await add('b',1,24)
 await add('c',1,3)
 await add('d',1,168)
 await add('unknown',1,null,0)
 await add('lost',1,2,0)
 await add('old',1,720)
 await add('expired',1,25,1,at-24*hour)
 await add('future',1,-1,1,at+1)
 assert.deepEqual({...await totals()},{openings:8,employers:6,week:5,day:4,dated:6,synced:at,
  weekEmployers:3,dayEmployers:2,smallBoardEmployers:2,smallBoardDayEmployers:1,smallBoardWeekEmployers:2})
})
