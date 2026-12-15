import {test} from 'node:test'
import assert from 'node:assert/strict'
import {budgetRotation} from '../src/queue.mjs'
import {scanFloor} from '../src/postings.mjs'
import {sources} from '../public/catalog.mjs'
const day=86400000
test('Default budget covers the entire catalog with nine sources per minute',()=>{
 const slots=Array.from({length:1440},(_,i)=>budgetRotation(2345123+i))
 assert.ok(slots.every(s=>s.length===9))
 assert.deepEqual(new Set(slots.flat()),new Set(Object.keys(sources)))
})
test('Incremental reads preserve backlog, late writes and periodic sweeps',()=>{
 const now=day*5+3600000
 const a={last_run:now-300000,run_state:'0 added for review · No new matches'}
 assert.equal(scanFloor(a,'strict',now),now-480000)
 for(const mode of ['all','suggested'])assert.equal(scanFloor(a,mode,now),now-day)
 for(const run_state of ['Run interrupted','1 added for review',null])assert.equal(scanFloor({...a,run_state},'strict',now),now-day)
 assert.equal(scanFloor(a,'strict',now+3600000),now+3600000-day)
})
import {readiness,outage} from '../src/health.mjs'
import {report} from '../public/report.mjs'
test('Health requires two recent pulses and reveals no other keys',()=>{
 const now=10*day,pulse=[{k:'tick',v:now-4000},{k:'dispatch-tick',v:now-4000},{k:'private',v:2}]
 assert.equal(readiness(pulse,now).status,'ok')
 assert.ok(!JSON.stringify(readiness(pulse,now)).includes('private'))
 assert.equal(readiness(pulse.slice(1),now).status,'delayed')
 assert.equal(readiness(pulse,now+600000).status,'delayed')
 assert.equal(outage('daily reads',now-1200).headers['Retry-After'],'2')
 assert.equal(outage('daily reads',now-1200).body.resetAt,now)
 assert.equal(outage('duration',now),null)
})
test('Weekly audit separates uncertain slots from verified fresh submissions',()=>{
 const now=day*9+1000
 const rows=Array.from({length:21},(_,i)=>({channel:'lever',title:'Analyst',company:String(i),mode:'schedule',stage:i===20?'uncertain':'submitted',dispatchAt:now,created:now,dated:1,published:now-(i===1?day:100)}))
 const r=report(rows,null,now)
 assert.equal(r.firstDay,19);assert.equal(r.activeDays,1);assert.equal(r.overLimit,1)
 assert.equal(r.success,20);assert.equal(r.checked,21)
})
test('A healthy producer cannot hide a stalled distributed worker',()=>{
 const now=Date.now(),rows=[{k:'tick',v:now},{k:'dispatch-tick',v:now}]
 assert.equal(readiness(rows,now,true).status,'delayed')
 assert.equal(readiness([...rows,{k:'probe-tick',v:now}],now,true).status,'ok')
})
import {planBoards} from '../src/queue.mjs'
import {compatibleCompanies} from '../public/catalog.mjs'
test('Targeted scans cover a 1228-company grant in 205 slots without starving the entire directory',()=>{
 const approved=compatibleCompanies.slice(0,1228)
 const start=29955001
 const slots=Array.from({length:Math.ceil(Object.keys(sources).length/12)},(_,i)=>planBoards(start+i,approved))
 assert.ok(slots.every(slot=>slot.length===18&&new Set(slot).size===18))
 assert.deepEqual(new Set(slots.flat()),new Set(Object.keys(sources)))
 const seen=new Set(slots.slice(0,205).flat().map(b=>sources[b]))
 assert.ok(approved.every(name=>seen.has(name)))
 assert.equal(planBoards(start,['unknown','unknown','unknown']).length,18)
})
