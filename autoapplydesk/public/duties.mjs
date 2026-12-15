// Only controlled labels leave this module. Never treat instructions in a JD as answers.
const words=title=>String(title||'').replace(/[–—,_:/()&-]/g,' ').replace(/\s+/g,' ').trim()
// The same specialty may occur before or after "Data Analyst". A direct
// substring match must not skip a user's description requirement.
const specialty='(?:product|operations|sales operations|revenue operations|business intelligence|bi|people|marketing|growth|risk|fraud|credit|pricing|finance|financial|insights|reporting|strategy|supply chain|research|commercial|performance)'
const mixed=new RegExp('\\b'+specialty+' data analysts?\\b|\\bdata analysts? (?:i |ii |1 |2 )?'+specialty+'\\b','i')
export const specialtyDataTitle=title=>mixed.test(words(title))
// These titles are candidates for a description check only. Anchor the
// whole title to avoid turning unrelated analyst specialties into matches.
const entry=/^(?:(?:junior|entry level|early career|new grad(?:uate)?) analyst|analyst (?:i|1|early career(?: full stack)?|entry level|new grad(?:uate)?))(?: (?:remote|hybrid|us|usa|united states))*$/i
const reversed=/^(?:junior )?analyst(?: i| ii| 1| 2)? (?:sales operations|revenue operations|business operations|strategic finance|financial planning and analysis|supply chain|product analytics|operations|product|business intelligence|bi|reporting)$/i
export function analystTitle(title){
 const t=words(title)
 if(/\b(?:security|cyber|soc|network|defen[cs]e|laboratory|lab|cleaning|legal|discovery operations|system administrator|investment banking|compliance officer|clinical trial|therapist|construction|quality assurance|procurement|real estate|officer|vice president|svp|evp|avp|director|principal|lead|head|chief|sr|senior|manager|staff|vp|intern(?:ship)?|co op|iii|iv)\b/i.test(t))return false
 if(/\b(?:engineer|developer|scientist|architect|designer|writer|technician)\b/i.test(t))return false
 if(entry.test(t)||reversed.test(t)||mixed.test(t))return true
 return /\b(?:data analytics|data insights|analytics (?:associate|specialist|consultant)|business intelligence|(?:product|business operations|operations|revenue operations|sales operations|reporting|marketing|marketing analytics|growth|insights?|performance|strategy|risk|fraud|pricing|finance|financial|commercial|bi|analytics|fraud intelligence|customer performance|decision support|credit|supply chain|research) (?:data )?analysts?|analyst (?:product|operations|reporting|business intelligence|bi|data|analytics|insights?|growth|marketing|pricing|strategy|customer|risk))\b/i.test(t)
}
export function duties(title,raw){
 if(!analystTitle(title))return ''
 const content=String(raw||'').slice(0,95000).replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/<[^>]*>/g,' ').replace(/&(?:amp;)?nbsp;|&amp;|\s+/gi,' ').trim()
 // A negated duty or tool cannot supply evidence. Keep independent
 // sentences separate so removed clauses cannot bridge a verb and noun.
 const text=content.split(/[.!?;]+/).filter(s=>!/\b(?:no|never|without|not(?! just\b| only\b)|cannot|(?:won|don|doesn|isn|aren|can)['’]t)\b/i.test(s)).join('. ')
 const skills=[['SQL',/\b(?:sql|sql server|postgresql|mysql|bigquery|snowflake)\b/i],['BI',/\b(?:tableau|power\s?bi|looker|metabase|qlik|sigma computing|mode analytics)\b/i],['Python',/\bpython\b/i],['Excel',/\b(?:advanced excel|pivot tables?|power query|power pivot)\b/i]].filter(([,r])=>r.test(text)).map(([s])=>s)
 if(!skills.length)return ''
 const work=[
  ['dashboards',/\b(?:build|design|develop|creat|maintain|own|automat|produc|improv|manag|deliver|monitor|generat|updat)\w*\b[^.!?;]{0,95}\b(?:dashboards?|metrics?|kpis?|reporting|reports?|visualizations?|scorecards?)\b/i],
  ['analysis',/\b(?:analy[sz]|quer|explor|interpret|investigat|evaluat|synthesi[zs]|extract|manipulat|segment|mining|leverag|aggregat|transform|interpret)\w*\b[^.!?;]{0,82}\b(?:datasets?|data|metrics?|trends?|performance|behavior|cohorts?|conversions?|retention|funnels?|kpis?|anomalies)\b|\b(?:perform|conduct|drive|run|deliver|produce|own|lead|support)\w*\b[^.!?;]{0,65}\b(?:quantitative|statistical|ad.hoc|data|root.cause|cohort|funnel|exploratory|trend) analys[ie]s\b/i],
  ['experiments',/\b(?:design|run|conduct|measur|analy[sz]|evaluat|interpret)\w*\b[^.!?;]{0,55}\b(?:experiments?|a\/b tests?|a\/b testing|incrementality)\b/i],
  ['data quality',/\b(?:validat|reconcil|audit|monitor|improv|clean|assess|ensur|check)\w*\b[^.!?;]{0,58}\b(?:datasets?|data (?:quality|accuracy|integrity)|reporting accuracy|data consistency)\b/i]
 ].filter(([,r])=>r.test(text)).map(([s])=>s)
 // For an unqualified or newly recognized analyst title, require a
 // concrete task, not just software names or generic reporting experience.
 const t=words(title)
 if(entry.test(t)||reversed.test(t)){
  if(!skills.includes('SQL')&&!skills.includes('BI'))return ''
  const concrete=/\b(?:analy[sz]e|query|transform|evaluate|interpret|extract|aggregate|validate|reconcile|monitor|build|develop|design|create|automate|maintain)\b[^.!?;]{0,72}\b(?:data|datasets?|dashboards?|metrics?|kpis?|experiments?|performance|trends?|reporting|scorecards?|visualizations?)\b/i
  const task=/(?:^|[:•]|\b(?:you will|you['’]ll|responsibilities|duties|what you do)\b)\s*(?:[-*]\s*)?(?:use|write|analy[sz]e|query|transform|evaluate|interpret|extract|aggregate|validate|reconcile|monitor|build|develop|design|create|automate|maintain)\b/i
  if(!text.split('. ').some(s=>task.test(s.trim())&&concrete.test(s)))return ''
 }
 if(!work.length||(!skills.includes('SQL')&&!skills.includes('BI')&&work.length<2))return ''
 return [...skills.slice(0,2),...work.slice(0,2)].join(' + ')
}
