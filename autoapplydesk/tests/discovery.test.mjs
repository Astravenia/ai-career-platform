import test from 'node:test'
import assert from 'node:assert/strict'
import {searchJobs,jobFamilies} from '../public/discovery.mjs'
import {DAY} from '../public/freshness.mjs'
import {rank,locationOK} from '../public/match.mjs'
import {sources,compatibleCompanies} from '../public/catalog.mjs'
const now=Date.now()
const job={id:'one',title:'Product Analyst',company:'Example Labs',location:'Detroit, MI · Remote',dated:1,published:now-1000,score:82,focus:true}
test('Related roles expand discovery while scheduled matches keep explicit role rules',()=>{
 const prefs={roles:['Data Analyst'],remote:'any',level:'graduate'}
 assert.equal(rank(job,prefs),null)
 assert.equal(rank(job,prefs,[],true).related,true)
 assert.equal(rank(job,{...prefs,filters:{excluded:[job.company]}},[],true),null)
 assert.equal(rank({...job,title:'Senior Product Analyst'},prefs,[],true),null)
 assert.ok(jobFamilies('Data Science Intern').includes('Data Scientist'))
 assert.ok(jobFamilies('Credit Risk Analyst').includes('Data Analyst'))
 assert.equal(locationOK('San Jose, Costa Rica'),false)
 assert.equal(locationOK('Des Moines, IA'),true)
})
test('Combined title, employer, remote, location, role and date filters exclude stale or undated jobs',()=>{
 const filters={query:'Example DA',location:'Detroit',remote:true,days:'7',focus:true,role:'Data Analyst'}
 const list=[job,{...job,focus:false},{...job,dated:0,published:null},{...job,published:now-7*DAY},{...job,location:'Chicago, IL'}]
 assert.deepEqual(searchJobs(list,filters,now),[job])
 assert.equal(searchJobs(list,{query:'example',days:1},now).length,3)
 assert.equal(searchJobs(list,{level:'intern'},now).length,0)
})
test('Company mix rotates employers in the same age band and newest sort is chronological',()=>{
 const a={...job,id:'two',published:now-2000}
 const b={...job,id:'three',published:now-3000,company:'Local Analytics'}
 assert.deepEqual(searchJobs([a,job,b],{},now),[job,b,a])
 assert.deepEqual(searchJobs([a,job,b],{order:'newest'},now),[job,a,b])
})
test('New boards have distinct company identities and eligible firms are a strict subset',()=>{
 const keys=Object.values(sources).map(v=>v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''))
 assert.equal(keys.length,new Set(keys).size)
 assert.ok(keys.length>10000 && compatibleCompanies.length>20 && compatibleCompanies.length<keys.length)
})
