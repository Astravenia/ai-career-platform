import {exec,hash,one} from './queue.mjs'
export const launchLimit=env=>Number.isSafeInteger(+env.BROWSER_STARTS_DAY)&&+env.BROWSER_STARTS_DAY>0?Math.min(1000000,+env.BROWSER_STARTS_DAY):500
export async function reserve(env,now){
 const key='ops:'+Math.floor(now/86400000)+':launches'
 const row=await one(env.DB,"INSERT INTO meta VALUES(?,1) ON CONFLICT(k) DO UPDATE SET v=v+1 WHERE v<? RETURNING v",key,launchLimit(env))
 if(!row)throw Error('budget')
}
export async function meter(db,uid,start,end){
 const day=Math.floor(start/86400000)
 const id='meter:'+day+':'+await hash(day+'|'+uid)
 const seconds=Math.max(1,Math.ceil((end-start)/1000))
 await exec(db,"INSERT INTO diagnostics VALUES(?,'meter',?,?) ON CONFLICT(id) DO UPDATE SET detail=CAST(detail AS INTEGER)+excluded.detail",id,start,String(seconds))
}
