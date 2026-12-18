const token=s=>String(s).toLowerCase().match(/[a-z][\w+#.-]{2,}/g)||[]
const skip=new Set('the and from for responsibilities about skills work with that your have our within are will role which this company data including years team like you into working where join such more other they their these experience using through'.split(' '))
export function keywords(text){
 const count=new Map()
 for(const word of token(text)){
  const w=word.replace(/[.-]$/,'')
  if(w.length>2&&!skip.has(w))count.set(w,(count.get(w)||0)+1)
 }
 return Array.from(count).sort((a,b)=>b[1]-a[1]).slice(0,100).map(r=>r[0])
}
// Only move adjacent bullets within the same position. Never generate candidate claims.
export function tailored(lines,jd){
 const words=keywords(jd),original=keywords(lines.join(' '))
 const score=s=>Array.from(new Set(token(s))).reduce((n,x)=>n+(words.includes(x)?1+(words.indexOf(x)<15?1:0):0),0)
 const out=[],pending=[]
 const flush=()=>{out.push(...pending.sort((a,b)=>score(b)-score(a)));pending.length=0}
 for(const line of lines){
  if(/^\s*[•●▪◦\-–*]\s+/.test(line))pending.push(line)
  else{flush();out.push(line)}
 }
 flush()
 const overlap=words.filter(x=>original.includes(x)).slice(0,12)
 const missing=words.filter(x=>!original.includes(x)).slice(0,8)
 return {lines:out,overlap,missing,moved:out.filter((s,i)=>s!==lines[i]).length}
}
export async function readResume(url){
 const r=await fetch(url,{cache:'no-store'})
 if(!r.ok||!r.headers.get('Content-Type')?.startsWith('application/pdf'))throw Error('Resume unavailable.')
 const lib=await import('/pdf.min.mjs')
 lib.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs'
 const pdf=await lib.getDocument({data:await r.arrayBuffer(),isEvalSupported:false}).promise
 const lines=[]
 try{
  for(let n=1;n<=pdf.numPages;n++){
   let line='',y=null
   const push=()=>{if(line.trim())lines.push(line.trim());line=''}
   for(const item of (await (await pdf.getPage(n)).getTextContent()).items){
    if(!item.str)continue
    if(y!==null&&Math.abs(y-item.transform[5])>3)push()
    line+=item.str;y=item.transform[5]
    if(item.hasEOL)push()
   }
   push()
  }
 }finally{await pdf.destroy()}
 if(!lines.length)throw Error('No readable PDF text. Paste your resume into the editor.')
 return lines
}
export function showDraft(modal,lines,jd){
 const result=tailored(lines,jd)
 modal.querySelector('#evidence20').textContent='Resume terms in this job · '+(result.overlap.join(', ')||'No clear overlap')+'. Job terms to review · '+(result.missing.join(', ')||'None')+'. Only include experience you can verify.'
 modal.querySelector('#draft20').value=result.lines.join('\n')
}
export function printDraft(text,letter=false){
 const sheet=document.createElement('article')
 sheet.id='sheet20'
 for(const [i,line] of text.split('\n').entries()){
  const h=letter?'p':!i?'h1':/^(?:experience|professional experience|work experience|education|skills|technical skills|projects|selected projects|certifications|summary|research experience|leadership|employment|publications)$/i.test(line.trim())?'h2':'p'
  const row=document.createElement(h)
  if(letter)row.style.margin='0 0 0.5em'
  row.textContent=line;sheet.append(row)
 }
 document.getElementById('sheet20')?.remove()
 document.body.append(sheet)
 window.addEventListener('afterprint',()=>sheet.remove(),{once:true})
 window.print()
}
