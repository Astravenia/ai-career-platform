// A required declaration can be embedded in prose instead of an API question.
export function hasDeclaration(content,approved=[]){
 const normalize=s=>String(s||'').replace(/&amp;/gi,'&').replace(/&lt;|&#60;/gi,'<').replace(/&gt;|&#62;/gi,'>').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;|\s+|\*/gi,' ').replace(/\s+/g,' ').trim().toLowerCase()
 let text=normalize(content)
 // Remove at most one occurrence of an exact, checked field.
 for(const label of approved)if(label)text=text.replace(normalize(label),' ')
 return /\bi (?:hereby |explicitly )?(?:acknowledge|certify|attest|consent|agree|confirm that i (?:have )?read|have read)\b|\bby (?:clicking|applying|submitting|sending|completing|continuing|selecting)\b.{0,220}\b(?:agree|accept|consent|certify|authorize|acknowledge|have read|attest)\b|\b(?:must|required to) (?:read and |review and )?(?:agree to|accept|acknowledge|consent to)\b.{0,100}\b(?:terms|policy|privacy|notice|processing)\b/i.test(text)
}
export async function checkPage(page,fields=[]){
 const text=await page.evaluate(()=>document.body.innerText)
 const labels=fields.filter(f=>f.value&&(f.notice||f.policyLink||f.type==='privacy')).map(f=>f.label)
 if(!text||hasDeclaration(text,labels))throw Error('declaration')
}
