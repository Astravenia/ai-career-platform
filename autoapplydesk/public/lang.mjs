const root=document.documentElement
const saved=()=>{try{return document.cookie.match(/(?:^|;\s*)aad_lang=(en|zh)(?:;|$)/)?.[1]||localStorage.getItem('aad.lang')}catch{return ''}}
export let zh=saved()!=='en'
export const t=(cn,en)=>zh?cn:en
export const switcher=()=>'<div class="language" role="group" aria-label="语言 / Language">'+['zh','en'].map(key=>'<button type="button" data-language="'+key+'" aria-pressed="'+(zh===(key==='zh'))+'">'+(key==='zh'?'中文':'EN')+'</button>').join('')+'</div>'
function apply(){
 root.lang=t('zh-CN','en')
 document.querySelectorAll('[data-language]').forEach(b=>b.setAttribute('aria-pressed',zh===(b.dataset.language==='zh')))
 const el=document.querySelector('title[data-cn]')
 if(el)el.textContent=t(el.dataset.cn,el.dataset.en)
}
apply()
document.addEventListener('click',e=>{
 const choice=e.target.closest('[data-language]')?.dataset.language
 if(!choice||zh===(choice==='zh'))return
 zh=choice==='zh'
 try{
  localStorage.setItem('aad.lang',choice)
  document.cookie='aad_lang='+choice+'; Path=/; Max-Age=31536000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'')+(/^(app\.)?autoapplydesk\.com$/.test(location.hostname)?'; Domain=autoapplydesk.com':'')
 }catch{}
 apply()
 window.dispatchEvent(new Event('desk-language'))
})
