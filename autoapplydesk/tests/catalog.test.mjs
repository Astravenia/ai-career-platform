import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fetchBoard,normalizeFeed} from '../src/feeds.mjs'
import {enrich} from '../src/postings.mjs'
import {compatibleCompanies,validJobKey,greenhouseLink} from '../public/catalog.mjs'

const id='8fb1615c-34bf-47c4-a1d1-b7b2f836bbd3'
test('Ashby uses a listed US location, stable public ID and provider timestamp',async()=>{
  const date='2026-01-05T09:30:00Z'
  const d={id,title:'Data Scientist',location:'London',address:{postalAddress:{addressCountry:'United Kingdom'}},isListed:true,publishedAt:date,secondaryLocations:[{location:'Bellevue',address:{postalAddress:{addressCountry:'United States'}}}]}
  const rows=await fetchBoard('openai',async url=>{
    assert.equal(url,'https://api.ashbyhq.com/posting-api/job-board/openai')
    return Response.json({jobs:[d,{...d,isListed:false}]})
  })
  const [j]=enrich('openai',rows,Date.parse(date)+1000)
  assert.equal(rows.length,1)
  assert.equal(j.id,'openai:'+id)
  assert.equal(j.url,'https://jobs.ashbyhq.com/openai/'+id)
  assert.match(j.location,/Bellevue/)
  assert.doesNotMatch(j.location,/London/)
  assert.equal(j.published,Date.parse(date))
  assert.ok(validJobKey(j.id))
  assert.ok(!compatibleCompanies.includes(j.company))
})
test('Lever fetches complete pages before storing and leaves posting age unknown',async()=>{
  const job=n=>({id:'10000000-0000-4000-a000-'+String(n).padStart(12,'0'),text:'Data Analyst',categories:{location:'New York'},country:'US'})
  const pages=Array.from({length:101},(_,n)=>job(n))
  const rows=await fetchBoard('palantir',async url=>{
    const offset=Number(new URL(url).searchParams.get('skip'))
    return Response.json(pages.slice(offset,offset+100))
  })
  const jobs=enrich('palantir',rows,Date.now())
  assert.equal(jobs.length,101)
  assert.ok(jobs.every(j=>validJobKey(j.id)&&!j.dated&&j.url.startsWith('https://jobs.lever.co/palantir/')))
  await assert.rejects(fetchBoard('palantir',async()=>Response.json(pages.slice(0,100))),/Incomplete/)
  assert.deepEqual(normalizeFeed('spotify',[]),[])
  assert.throws(()=>normalizeFeed('spotify',{}))
})
test('Board identity and trusted employer links cover custom domains and UUIDs',()=>{
  assert.ok(validJobKey('1password:'+id))
  assert.ok(!validJobKey('openai:12345'))
  assert.ok(!validJobKey('absent:'+id))
  const url='https://www.brex.com/careers/12345?gh_jid=12345'
  assert.equal(greenhouseLink('brex',{absolute_url:url,id:12345}),url)
  assert.ok(!greenhouseLink('brex',{absolute_url:'https://example.org',id:12345}).includes('example.org'))
})
