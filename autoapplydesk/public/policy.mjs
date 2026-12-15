import {sources,compatibleCompanies} from './catalog.mjs'
export const companyNames=Object.values(sources).sort()
export const supported=compatibleCompanies
export const maxAuto=20
const key=v=>v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
export function companyList(values){
 if(!Array.isArray(values)||values.length>60)throw Error('Use up to 60 companies per list.')
 const seen=new Set(),names=[]
 for(const v of values){
  if(typeof v!=='string'||v.length>90||!key(v)||/[,，;\n]/.test(v))throw Error('Check each company name.')
  const k=key(v)
  if(!seen.has(k))names.push(companyNames.find(n=>key(n)===k)||v.trim().replace(/\s+/g,' '))
  seen.add(k)
 }
 return names
}
export function policy(input){
 if(!Number.isInteger(input?.limit)||input.limit<1||input.limit>maxAuto)throw Error('Select a daily limit from 1 to '+maxAuto+'.')
 const excluded=companyList(input.excluded)
 const priority=companyList(input.priority).filter(c=>!excluded.some(e=>key(e)===key(c)))
 if(input.allowUndated===true&&input.dataTrack!==true)throw Error('Select the data track before using undated openings.')
 return {limit:input.limit,excluded,priority,...(input.dataTrack===true?{dataTrack:true,allowUndated:input.allowUndated===true}:{}),...(input.analystDuties===true?{analystDuties:true}:{})}
}
export const permitted=(rules,list=supported)=>list.filter(c=>!rules.excluded.includes(c))

