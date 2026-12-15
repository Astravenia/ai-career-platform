// Public service status. Contains no customer counts, account data or application outcomes.
const day=86400000
export function outage(reason,now){
 const resetAt=(Math.floor(now/day)+1)*day
 if(!['daily reads','daily writes','daily allowance'].includes(reason))return null
 return {body:{error:'Daily database capacity reached. Search and submission status cannot be verified. Check receipts before retrying any application.',code:'capacity',resetAt},headers:{'Retry-After':String(Math.ceil((resetAt-now)/1000))}}
}
export function readiness(rows,now,distributed=false){
 const values=new Map(rows.map(({k,v})=>[k,v]))
 const pulse=k=>{
  const stamp=values.get(k)
  return {at:stamp||null,current:Number.isSafeInteger(stamp)&&stamp<=now+5000&&stamp>=now-600000}
 }
 const inventory=pulse('tick'),queue=pulse('dispatch-tick')
 const consumer=distributed?pulse('probe-tick'):null
 return {checkedAt:now,status:inventory.current&&queue.current&&(!distributed||consumer.current)?'ok':'delayed',inventory,queue,consumer}
}
