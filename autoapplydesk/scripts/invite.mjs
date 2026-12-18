import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const key=randomBytes(32).toString('base64url'),h=createHash('sha256').update(key).digest('hex');
const path=process.argv[3];
if(!['--local','--remote'].includes(process.argv[2])||!path)throw Error('Provide --local or --remote and a new private output path outside the project.');
writeFileSync(path,key,{mode:0o600,flag:'wx'});
execFileSync('node_modules/.bin/wrangler',['d1','execute','autoapplydesk-beta',process.argv[2],'--command',"INSERT INTO accounts (id,login_hash,created) VALUES ('"+randomUUID()+"','"+h+"',"+Date.now()+")"],{stdio:'inherit'});
