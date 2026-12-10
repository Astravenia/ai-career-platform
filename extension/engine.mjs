export function pageAction(action,payload={}){
  function classify(info){
    const s=String(info.label||"").toLowerCase().replace(/[_-]+/g," ").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
    if(info.type==="file")return /\b(resume|cv|curriculum vitae)\b/.test(s)?"resume":null;
    if(!["text","email","tel","url"].includes(info.type))return null;
    if(/\b(salary|compensation|visa|sponsor|authorization|gender|race|ethnicity|disability|veteran|password|citizenship|signature|consent|reference|manager|employer|legal|preferred)\b/.test(s))return null;
    if(/\b(first name|given name)\b/.test(s))return "first";
    if(/\b(last name|family name|surname)\b/.test(s))return "last";
    if(/^(full name|name|candidate name|applicant name|name name)$/.test(s)||/\bfull name\b/.test(s))return "full";
    if(info.type==="email"||/\b(e mail|email)\b/.test(s))return "email";
    if(info.type==="tel"||/\b(phone|telephone|mobile)\b/.test(s))return "phone";
    if(/\blinkedin\b/.test(s))return "linkedin";
    return null;
  }
  function site(url){
    const m=String(url).match(/^(https?):\/\/([^/]+)(\/[^?#]*)?(?:[?#].*)?$/i);if(!m)return null;
    const scheme=m[1].toLowerCase(),host=m[2].toLowerCase(),path=m[3]||"/";
    if(scheme==="http"&&["localhost:8765","127.0.0.1:8765"].includes(host)&&path==="/extension/demo.html")return "demo";
    if(scheme!=="https")return null;
    if(["jobs.lever.co","jobs.eu.lever.co"].includes(host)&&/^\/[a-z0-9_-]+\/[0-9a-f-]{36}\/apply\/?$/i.test(path))return "lever";
    if(["boards.greenhouse.io","job-boards.greenhouse.io","boards.eu.greenhouse.io","job-boards.eu.greenhouse.io"].includes(host)&&/^\/[^/]+\/jobs\/\d+\/?$/.test(path))return "greenhouse";
    return null;
  }
  if(action==="classify")return classify(payload);
  if(action==="site")return site(payload.url);
  const provider=site(location.href);
  if(!provider)throw Error("Unsupported page. Open a supported hosted application form.");
  if(action!=="scan"&&payload.url!==location.href)throw Error("Page changed. Scan again.");
  const visible=e=>{const s=getComputedStyle(e);return e.getClientRects().length>0&&s.visibility!=="hidden"&&s.display!=="none"&&!e.closest("[hidden],[aria-hidden=true]")};
  const enabled=e=>!e.disabled&&!e.readOnly&&!e.closest("fieldset:disabled");
  const label=e=>{const labels=[...(e.labels||[])].map(n=>n.textContent.trim());const referenced=(e.getAttribute("aria-labelledby")||"").split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent||"");return [...labels,...referenced,e.getAttribute("aria-label"),e.getAttribute("placeholder"),e.name,e.id].filter(Boolean).join(" ").slice(0,300)};
  const candidates=[...document.querySelectorAll("form")].map(form=>{const inputs=[...form.querySelectorAll("input")].filter(e=>enabled(e)&&visible(e));const matches=inputs.map(e=>({e,field:classify({type:e.type,label:label(e)}),label:label(e)})).filter(x=>x.field);const counts=matches.reduce((o,x)=>(o[x.field]=(o[x.field]||0)+1,o),{});return {form,matches:matches.filter(x=>counts[x.field]===1),ambiguous:matches.filter(x=>counts[x.field]>1).map(x=>x.label),score:new Set(matches.map(x=>x.field)).size}}).filter(x=>x.score>=2&&x.matches.some(y=>y.field==="email")&&x.matches.some(y=>["first","full"].includes(y.field)));
  if(candidates.length!==1)throw Error("No unique supported application form found. Complete the form manually.");
  const {form,matches,ambiguous}=candidates[0];
  const required=()=>[...form.querySelectorAll("input,select,textarea")].filter(e=>enabled(e)&&visible(e)&&e.required&&!e.validity.valid).map(e=>label(e)||e.type).slice(0,30);
  const challenge=()=>Boolean(document.querySelector('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare.com"],.g-recaptcha,.h-captcha,.cf-turnstile'));
  if(action==="scan")return {provider,url:location.href,title:document.title.slice(0,200),fields:matches.map(x=>({field:x.field,label:x.label,occupied:x.e.type==="file"?x.e.files.length>0:Boolean(x.e.value)})),ambiguous,required:required(),challenge:challenge()};
  if(action==="fill"){
    const filled=[],skipped=[];
    for(const {e,field} of matches){
      if(e.type==="file"){
        if(e.files.length||!payload.resume){skipped.push(field);continue}
        try{const bytes=Uint8Array.from(atob(payload.resume.base64),c=>c.charCodeAt(0));if(bytes.length>5*1024*1024||!payload.resume.name.toLowerCase().endsWith(".pdf")||String.fromCharCode(...bytes.slice(0,5))!=="%PDF-")throw Error();if(e.accept&&!e.accept.split(",").some(x=>[".pdf","application/pdf","application/*","*/*"].includes(x.trim().toLowerCase())))throw Error();const dt=new DataTransfer();dt.items.add(new File([bytes],payload.resume.name,{type:"application/pdf"}));e.files=dt.files;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));if(e.files.length===1)filled.push(field);else skipped.push(field)}catch{skipped.push(field)}
        continue;
      }
      const value=payload.profile?.[field];
      if(e.value||typeof value!=="string"||!value.trim()){skipped.push(field);continue}
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;
      if(!setter){skipped.push(field);continue}
      setter.call(e,value.trim());e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));if(e.value===value.trim())filled.push(field);else skipped.push(field);
    }
    return {provider,url:location.href,filled,skipped,ambiguous,required:required(),challenge:challenge()};
  }
  if(action==="demo-submit"){
    if(provider!=="demo"||challenge()||!form.checkValidity())throw Error("Only the complete local demo can be submitted by the extension.");
    const buttons=[...form.querySelectorAll('button[type="submit"],input[type="submit"]')].filter(e=>visible(e)&&enabled(e));
    if(buttons.length!==1)throw Error("Ambiguous submit button.");
    form.requestSubmit(buttons[0]);return {state:"demo-attempted",receipt:document.getElementById("demo-receipt")?.textContent||""};
  }
  throw Error("Unknown action.");
}
