// A required declaration can be embedded in prose instead of an API question.
export function hasDeclaration(content,approved=[]){
 const normalize=s=>String(s||'').replace(/&amp;/gi,'&').replace(/&lt;|&#60;/gi,'<').replace(/&gt;|&#62;/gi,'>').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;|\s+|\*/gi,' ').replace(/\s+/g,' ').trim().toLowerCase()
 let text=normalize(content)
 // Remove at most one occurrence of an exact, checked field.
 for(const label of approved)if(label)text=text.replace(normalize(label),' ')
 return /\bi (?:hereby |explicitly )?(?:acknowledge|certify|attest|consent|agree|confirm that i (?:have )?read|have read)\b|\bby (?:clicking|applying|submitting|sending|completing|continuing|selecting)\b.{0,220}\b(?:agree|accept|consent|certify|authorize|acknowledge|have read|attest)\b|\b(?:must|required to) (?:read and |review and )?(?:agree to|accept|acknowledge|consent to)\b.{0,100}\b(?:terms|policy|privacy|notice|processing)\b/i.test(text)
}
// Only the local adapter can issue this after a definite pre-click rejection.
// Never translate an exception from the browser or a timeout into this type.
export class BeforeClick extends Error {}
export async function checkPage(page,fields=[],panel=false,finalCheck=false){
 // Adjacent text blocks can run together when read from the page root.
 // Inspect the visible prompts separately too, including newly added prose.
 const text=panel?await page.evaluate(()=>[
  document.body.innerText,
  ...[...document.querySelectorAll('#form p,#form span,#form label,#form li,#form legend,#form [role=note],#form div')].filter(e=>e.getClientRects().length&&e.childElementCount<2).map(e=>e.innerText)
 ].join('\n').trim()):await page.evaluate(()=>document.body.innerText)
 const labels=fields.filter(f=>f.value&&(f.notice||f.policyLink||f.type==='privacy')).map(f=>f.label)
 if(!text||typeof text!=='string')throw Error('declaration')
 if(hasDeclaration(text,labels)){
  if(finalCheck)throw new BeforeClick('declaration')
  throw Error('declaration')
 }
 if(panel)return text
}
