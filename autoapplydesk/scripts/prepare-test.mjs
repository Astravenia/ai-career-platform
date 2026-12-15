import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'autodesk-check-'));
// A clean source download has no live posting snapshot. Seed only a disposable
// Wrangler local database. Avoid using a real job URL for the mock match.
import {planBoards} from '../src/queue.mjs'
const now=Date.now(),minute=Math.floor(now/60000)
const stamps=[...new Set(Array.from({length:6},(_,i)=>planBoards(minute+i)).flat())]
const rows=['initial-015',...stamps].map(k=>"('"+k.replaceAll("'","''")+"',"+now+")")
const sql=join(dir,'jobs.sql')
writeFileSync(sql,[
 "DELETE FROM meta WHERE k='scan-slot'",
 "INSERT OR REPLACE INTO meta VALUES "+rows.join(','),
 "INSERT OR REPLACE INTO jobs VALUES('stripe:987654','Stripe','Data Analyst','Seattle','https://example.org/fixture',"+now+")",
 "INSERT OR REPLACE INTO posting_meta VALUES('stripe:987654','Stripe',NULL,NULL,'data analyst|seattle',"+[now,now,now,now,1].join(',')+")"
].join(';\n')+';\n')
execFileSync('node_modules/.bin/wrangler',['d1','execute','autoapplydesk-beta','--local','--file',sql],{stdio:'ignore'})
for(const f of ['key','second','extra-key','extra-second','manager','recipient','other']){
 execFileSync(process.execPath,['scripts/invite.mjs','--local',join(dir,'local-'+f)],{stdio:'ignore'});
}
// Simulate two separate verified Google logins only in Wrangler's local fixture.
for(const [key,email] of [['recipient','tester@example.org'],['other','other@example.org']]){
 const hash=createHash('sha256').update(readFileSync(join(dir,'local-'+key),'utf8')).digest('hex')
 const q=" FROM accounts WHERE login_hash='"+hash+"'"
 execFileSync('node_modules/.bin/wrangler',['d1','execute','autoapplydesk-beta','--local','--command',"INSERT INTO identity SELECT id,'"+email+"'"+q+"; INSERT INTO google_accounts SELECT '"+randomUUID()+"',id"+q],{stdio:'ignore'})
}
execFileSync(process.execPath,['--test','tests/workspace.test.mjs'],{stdio:'inherit',env:{...process.env,DESK_LOCAL:'1',DESK_FIXTURES:dir}});
