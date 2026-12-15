import test from 'node:test'
import assert from 'node:assert/strict'
import {audit} from '../scripts/audit-sources.mjs'
import {DAY} from '../public/freshness.mjs'

test('Audit separates feed failure, age, missing dates and duplicate city listings',async()=>{
 const now=Date.parse('2026-12-15T12:00:00Z')
 const row=(id,age,city='Seattle')=>({id,title:'Data Analyst',location:{name:city},internal_job_id:id,
  first_published:age==null?null:new Date(now-age).toISOString()})
 const result=await audit(['koddi','quo','duetti','vinci'],async url=>{
  if(url.includes('/koddi/'))return Response.json({jobs:[row(1,1000),row(2,DAY,'Boston'),row(3,7*DAY),row(4,null),row(5,31*DAY)]})
  if(url.endsWith('/quo'))return Response.json({jobs:[]})
  if(url.includes('/duetti?'))return Response.json([{id:'12345678-1234-1234-1234-123456789012',text:'Business Analyst',country:'US',createdAt:now-100}])
  return new Response(null,{status:503})
 },now)
 const [gh,empty,undated,failed]=result.boards
 assert.deepEqual(gh,{key:'koddi',kind:'greenhouse',status:'dated',volume:5,mapped:5,visible:4,dated:3,week:2,uniqueWeek:1,day:1})
 assert.equal(empty.status,'no_dated_match')
 assert.equal(empty.volume,0)
 assert.equal(undated.visible,1)
 assert.equal(undated.week,0)
 assert.equal(undated.status,'no_dated_match')
 assert.deepEqual(failed,{key:'vinci',kind:'ashby',status:'error'})
})
test('Audit validates the full batch before reading any public feed',async()=>{
 let calls=0
 for(const keys of [[],['quo','quo'],['koddi','not-a-board-123'],['vinci','__proto__']]){
  await assert.rejects(audit(keys,async()=>{calls++}))
 }
 assert.equal(calls,0)
})
