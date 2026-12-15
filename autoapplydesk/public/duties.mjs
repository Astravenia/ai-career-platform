// Only controlled labels leave this module. Never treat instructions in a JD as answers.
// A plain Business Analyst title is useful for discovery. Require a
// first-person or imperative analytic task in the current employer text.
export const businessTitle=title=>/^(?:(?:junior|entry[ -]level|associate) )?business analyst(?: i| 1)?$/i.test(String(title||'').replace(/\s+/g,' ').trim())
function businessDuties(raw){
 const parts=String(raw||'').slice(0,95000).replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
  .replace(/<\/?(?:li|p|br|div)\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,' ')
  .replace(/&(?:amp;)?nbsp;|&amp;/gi,' ').split(/[\n\r.!?;•·]+/)
  .map(s=>s.replace(/\s+/g,' ').trim()).filter(s=>s&&!/\b(?:never|no|not|without|cannot|(?:don|won|doesn|isn|aren|can)['’]t|optional|nice to have|not required)\b/i.test(s))
 const text=parts.join('. ')
 const tool=/\b(?:sql|postgresql|bigquery|snowflake)\b/i.test(text)?'SQL':
  /\b(?:tableau|power\s?bi|looker|metabase|qlik)\b/i.test(text)?'BI':
  /\bexcel\b/i.test(text)&&/\b(?:pivot\s?tables?|power query|power pivot)\b/i.test(text)?'Excel':''
 if(!tool)return ''
 const tasks=parts.map(s=>s.replace(/^[-*]\s*/,'').replace(/^(?:responsibilities|duties|what you['’]ll do)\s*:?\s+/i,'').replace(/^you(?: will|['’]ll)\s+/i,'').replace(/^(?:use|using) (?:sql|tableau|power bi|excel) to /i,''))
 const dashboards=tasks.some(s=>/^(?:build|develop|create|maintain|design|automate)(?: and (?:maintain|build|improve|update))?\s+(?:[\w-]+\s+){0,5}(?:dashboards?|scorecards?|kpi reports?)\b/i.test(s))
 const analysis=tasks.some(s=>/^(?:analy[sz]e|query|interpret|transform|extract|investigate|evaluate)\s+(?:[\w-]+\s+){0,6}(?:data|datasets?|metrics|kpis|trends|cohorts|sales performance|conversion rates?)\b/i.test(s))
 const reporting=tasks.some(s=>/^(?:own|deliver|produce|automate|prepare)\b[^.;]{0,56}\b(?:sales|revenue|performance|kpi|financial) report(?:ing|s)?\b/i.test(s))
 if(!dashboards&&!analysis)return ''
 if(tool==='Excel'&&!(analysis&&dashboards||reporting&&(analysis||dashboards)))return ''
 return [tool,dashboards&&'dashboards',analysis&&'analysis',reporting&&'reporting'].filter(Boolean).join(' + ')
}
export function analystTitle(title){
 if(/^(?:(?:junior|entry[ -]level|associate) )?operation analyst(?: i| ii| 1| 2)?$/i.test(String(title||'').trim()))return true
 if(businessTitle(title))return true
 const t=String(title||'').replace(/[–—,_:/()&-]/g,' ').replace(/\s+/g,' ').trim()
 if(/\b(?:security|cyber|soc|network|defen[cs]e|laboratory|lab|cleaning|legal|discovery operations|system administrator|investment banking|compliance officer|clinical trial|therapist|construction|quality assurance|procurement|real estate|officer|vice president|director|principal|lead|head|chief|sr|senior|manager|staff|vp|intern(?:ship)?|co op|iii|iv)\b/i.test(t))return false
 return /\b(?:data analytics|data insights|analytics (?:associate|specialist|consultant)|business intelligence|(?:product|business operations|operations|revenue operations|sales operations|reporting|marketing|marketing analytics|growth|insights?|performance|strategy|risk|fraud|pricing|finance|financial|commercial|bi|analytics|fraud intelligence|customer performance|decision support|credit|supply chain|research) (?:data )?analysts?|analyst (?:product|operations|reporting|business intelligence|bi|data|analytics|insights?|growth|marketing|pricing|strategy|customer|risk))\b/i.test(t)&&!/\b(?:engineer|developer|scientist|architect|designer|writer|technician)\b/i.test(t)
}
export function duties(title,raw){
 if(businessTitle(title))return businessDuties(raw)
 if(!analystTitle(title))return ''
 const text=String(raw||'').slice(0,95000).replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/<[^>]*>/g,' ').replace(/&(?:amp;)?nbsp;|&amp;|\s+/gi,' ').trim()
 const skills=[['SQL',/\b(?:sql|sql server|postgresql|mysql|bigquery|snowflake)\b/i],['BI',/\b(?:tableau|power\s?bi|looker|metabase|qlik|sigma computing|mode analytics)\b/i],['Python',/\bpython\b/i],['Excel',/\b(?:advanced excel|pivot tables?|power query|power pivot)\b/i]].filter(([,r])=>r.test(text)).map(([s])=>s)
 if(!skills.length)return ''
 const work=[
  ['dashboards',/\b(?:build|design|develop|creat|maintain|own|automat|produc|improv|manag|deliver|monitor|generat|updat)\w*\b[^.!?;]{0,95}\b(?:dashboards?|metrics?|kpis?|reporting|reports?|visualizations?|scorecards?)\b/i],
  ['analysis',/\b(?:analy[sz]|quer|explor|interpret|investigat|evaluat|synthesi[zs]|extract|manipulat|segment|mining|leverag|aggregat|transform|interpret)\w*\b[^.!?;]{0,82}\b(?:datasets?|data|metrics?|trends?|performance|behavior|cohorts?|conversions?|retention|funnels?|kpis?|anomalies)\b|\b(?:perform|conduct|drive|run|deliver|produce|own|lead|support)\w*\b[^.!?;]{0,65}\b(?:quantitative|statistical|ad.hoc|data|root.cause|cohort|funnel|exploratory|trend) analys[ie]s\b/i],
  ['experiments',/\b(?:design|run|conduct|measur|analy[sz]|evaluat|interpret)\w*\b[^.!?;]{0,55}\b(?:experiments?|a\/b tests?|a\/b testing|incrementality)\b/i],
  ['data quality',/\b(?:validat|reconcil|audit|monitor|improv|clean|assess|ensur|check)\w*\b[^.!?;]{0,58}\b(?:datasets?|data (?:quality|accuracy|integrity)|reporting accuracy|data consistency)\b/i]
 ].filter(([,r])=>r.test(text)).map(([s])=>s)
 if(!work.length||(!skills.includes('SQL')&&!skills.includes('BI')&&work.length<2))return ''
 return [...skills.slice(0,2),...work.slice(0,2)].join(' + ')
}
