import http from 'node:http';
import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {submit} from './src/submission.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const port=Number(process.env.PORT||8000),host='127.0.0.1',origin='http://'+host+':'+port;
const config={region:process.env.LEVER_REGION||'global',site:(process.env.LEVER_SITE||'').toLowerCase(),postings:(process.env.LEVER_POSTINGS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean),key:process.env.LEVER_API_KEY||''};
const dir=root+'.local';mkdirSync(dir,{recursive:true,mode:0o700});const file=dir+'/submission-ledger.json';
let data={};try{data=JSON.parse(readFileSync(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
const ledger={get:k=>data[k],set:(k,v)=>{const next={...data,[k]:v};writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});renameSync(file+'.tmp',file);data=next}};
const hash=s=>createHash('sha256').update(s).digest('hex');
let lastLive=0;
async function transport(r,key){
  const wait=Math.max(0,lastLive+1000-Date.now());lastLive=Date.now()+wait;if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  const api=r.region==='eu'?'api.eu.lever.co':'api.lever.co';
  const url=new URL('https://'+api+'/v0/postings/'+r.site+'/'+r.posting);url.searchParams.set('key',key);
  const form=new FormData();form.set('name',r.name);form.set('email',r.email);form.set('resume',new Blob([r.resume],{type:'text/plain'}),'resume.txt');
  const response=await fetch(url,{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(20000)});
  let result;try{result=await response.json()}catch{}return {status:response.status,data:result};
}
const assets=new Map([['/','index.html'],['/index.html','index.html'],['/styles.css','styles.css'],['/src/app.mjs','src/app.mjs'],['/src/model.mjs','src/model.mjs'],['/src/submission-ui.mjs','src/submission-ui.mjs']]);
const mime={html:'text/html',css:'text/css',mjs:'text/javascript'};
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
http.createServer(async(req,res)=>{
res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
if(req.headers.host!==host+':'+port){json(res,403,{error:'Invalid host'});return}
if(req.method==='GET'&&assets.has(req.url)){try{const path=assets.get(req.url);const bytes=readFileSync(root+path);res.writeHead(200,{'Content-Type':mime[path.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-store'});res.end(bytes)}catch{json(res,404,{error:'Asset unavailable'})}return}
if(req.method!=='POST'||req.url!=='/api/apply'){json(res,404,{error:'Not found'});return}
if(req.headers.origin!==origin||req.headers['x-astravenia-client']!=='local-v1'||!String(req.headers['content-type']).startsWith('application/json')){json(res,403,{error:'Same-origin requests only'});return}
try{let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>300000){json(res,413,{error:'Request too large'});return}chunks.push(c)}
const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));json(res,200,await submit(body,{config,ledger,hash,transport,now:()=>new Date().toISOString()}));
}catch{json(res,400,{error:'Request failed. Check inputs; verify any uncertain live submission before retrying.'})}
}).listen(port,host,()=>console.log('AI Career local workspace: '+origin));
