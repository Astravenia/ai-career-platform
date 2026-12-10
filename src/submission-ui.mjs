export function applicationForm(record,onResult){
const form=document.createElement('form');const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
const field=(title,type,value='')=>{const l=el('label',title);const input=el('input');input.type=type;input.value=value;input.required=true;l.append(input);form.append(l);return input};
form.append(el('h4','Automatic application'));
const url=field('Official Lever posting URL','url',record.job.url||'');const name=field('Candidate full name','text');const email=field('Candidate email','email');
const mode=el('select');for(const [v,t] of [['demo','Demo (no network)'],['live','Live — authorized postings only']])mode.append(new Option(t,v));const modeLabel=el('label','Mode');modeLabel.append(mode);form.append(modeLabel);
const consent=el('input');consent.type='checkbox';consent.required=true;const label=el('label','I approve the exact saved resume and authorize this application.');label.prepend(consent);form.append(label,el('p','Live mode sends a text attachment. Demo does not contact Lever.'));
const button=el('button','Run application');button.type='submit';const msg=el('p');msg.setAttribute('role','status');form.append(button,msg);
form.addEventListener('submit',async e=>{e.preventDefault();if(!consent.checked)return;if(mode.value==='live'){try{const key=u=>{const a=new URL(u);return a.origin+a.pathname.replace(/\/apply\/?$/,'').replace(/\/$/,'')};if(!record.job.url||key(record.job.url)!==key(url.value))throw Error()}catch{msg.textContent='Live posting must match the saved job URL.';return}if(!confirm('Submit approved resume to '+url.value+' as '+email.value+'?'))return}button.disabled=true;msg.textContent='Processing…';
try{const response=await fetch('/api/apply',{method:'POST',headers:{'Content-Type':'application/json','X-Astravenia-Client':'local-v1'},body:JSON.stringify({url:url.value,name:name.value,email:email.value,resume:record.resume,consent:true,mode:mode.value})});const result=await response.json();if(!response.ok)throw Error();msg.textContent=result.state+(result.receipt?' · '+result.receipt:'')+(result.message?' · '+result.message:'');onResult(result)}catch{msg.textContent='Cannot confirm result. Verify any live attempt before retrying. Run node server.mjs.'}finally{button.disabled=false}});
return form;
}
