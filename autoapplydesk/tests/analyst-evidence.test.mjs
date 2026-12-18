import {test} from 'node:test'
import assert from 'node:assert/strict'
import {analystTitle,duties} from '../public/duties.mjs'
import {rank} from '../public/match.mjs'
import {jobFamilies} from '../public/discovery.mjs'
const p={roles:['Data Analyst'],level:'graduate',filters:{analystDuties:true}}
const positive='Use SQL to analyze customer data and build dashboards.'
const related=['Analyst I - REMOTE','Analyst, Early Career (Full Stack)','Junior Analyst, Sales Operations','Analyst, Strategic Finance','Analyst I, Product','Entry-level Analyst']
const row=(title,content)=>({title,company:'Fixture',location:'Seattle',evidence:duties(title,content)})
test('Entry titles are discoverable but never sufficient for automatic matching',()=>{
 for(const title of related){
  assert.ok(jobFamilies(title).includes('Data Analyst'),title)
  assert.ok(rank(row(title,positive),p)?.dutyMatch,title)
  assert.equal(rank(row(title,positive),{...p,filters:{}}),null)
  for(const text of ['Tableau. SQL.','SQL. Experience building dashboards is a plus.','Our customers use SQL to analyze data.','You will not analyze data using SQL.','No SQL required. Build dashboards.','Schedule client calls.','']){
   assert.equal(rank(row(title,text),p),null,title+' '+text)
  }
 }
})
test('Specialty data titles cannot use the direct label to evade duty matching',()=>{
 for(const title of ['Product Data Analyst','Data Analyst, BI','People Data Analyst','Operations Data Analyst','Data Analyst II – Marketing','BI Analyst']){
  assert.equal(rank(row(title,'SQL. You will not build dashboards.'),p),null,title)
  assert.ok(rank(row(title,'No travel. Build dashboards with SQL.'),p)?.dutyMatch,title)
  assert.equal(rank(row(title,positive),{...p,filters:{}}),null,title)
 }
 assert.ok(rank(row('Data Analyst',''),p))
 assert.ok(!rank(row('Data Analyst',''),p).dutyMatch)
})
test('Unrelated or senior titles stay outside the new entry rule',()=>{
 for(const title of ['Analyst III','Analyst I, Security','Legal Analyst I','Compliance Analyst I','Junior Analyst Intern','Analyst, Application Development','VP, Product Analyst','Lead Operations Analyst','Analyst I, Sales Engineering','Cyber Security Analyst','Cleaning Lab Product Analyst','Analyst, Commercial Real Estate','Analyst I, Security Operations']){
  assert.equal(analystTitle(title),false,title)
  assert.equal(rank(row(title,positive),p),null,title)
 }
})
