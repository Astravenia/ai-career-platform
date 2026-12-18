const day=86400000
// Review in storage is also used for a bookmark. Only an actual dispatch hold
// is evidence that the automatic path needs attention.
export const onHold=a=>a.status==='review'&&a.stage==='review'&&!a.receiptAt&&a.channel!=='sandbox'
export const recordState=a=>a.status==='review'&&!onHold(a)?'saved':a.status
export function totals(rows,at=Date.now()){
 const start=Math.floor(at/day)*day
 const out={site:0,email:0,review:0,saved:0,uncertain:0,success:0,today:0,held:0,processing:0}
 for(const a of rows){
  if(a.channel==='sandbox')continue
  const site=a.stage==='submitted'||a.status==='submitted'
  const email=!!a.receiptAt||a.status==='confirmed'
  if(site)out.site++
  if(email)out.email++
  if(site||email)out.success++
  if(onHold(a))out.review++
  else if(a.status==='review')out.saved++
  if(a.status==='uncertain'||a.stage==='uncertain'&&!email)out.uncertain++
  if(a.mode==='schedule'&&a.dispatchAt>=start&&a.dispatchAt<start+day){
   if(site||email)out.today++
   else if(a.stage==='uncertain'||a.stage==='sending')out.held++
   else if(['queued','filling'].includes(a.stage))out.processing++
  }
 }
 return out
}
