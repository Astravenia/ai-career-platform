import {enrich} from '../src/postings.mjs'
import fs from 'node:fs'
const source=JSON.parse(fs.readFileSync(process.argv[2]))
const now=Date.now(),rows=enrich('stripe',source.jobs||source,now)
if(!rows.length)throw Error('No filter matches')
const quote=x=>x==null?'NULL':typeof x==='number'?String(x):"'"+x.replaceAll("'","''")+"'"
const values=row=>row.map(quote).join(',')
fs.writeFileSync(process.argv[3],rows.map(j=>
 'INSERT OR REPLACE INTO jobs VALUES('+values([j.id,j.company,j.title,j.location,j.url,now])+');\n'+
 'INSERT OR REPLACE INTO posting_meta VALUES('+values([j.id,j.company,j.opening,j.req,j.fingerprint,j.published,j.edited,now,now,j.dated])+');'
).join('\n')+"\nINSERT OR REPLACE INTO meta VALUES('stripe',"+now+");\n")
console.log('Local snapshot rows',rows.length)
