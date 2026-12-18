// Offline scheduler comparison. Every modeled request succeeds. No HTTP or account data.
import {planBoards,standbyBoards,refillBoards} from '../src/queue.mjs'
import {sources,compatibleCompanies as companies,smallBoard} from '../public/catalog.mjs'
const start=Math.floor(1797306960219/60000)
const baseline=new Map(),candidate=new Map()
let originalReads=0,newReads=0
function advance(minutes,history,planned,reserve){
 const at=minutes*60000
 const stamps=[...planned,...reserve].filter(k=>history.has(k)).map(k=>({k,v:history.get(k)}))
 const queue=refillBoards(planned,reserve,stamps,at)
 for(const board of queue)history.set(board,at)
 return queue.length
}
const counts=m=>[m.size,[...m.keys()].filter(smallBoard).length]
console.log('minutes,old_unique,old_small,old_attempts,new_unique,new_small,new_attempts')
for(let i=0;i<1440;i++){
 const minute=start+i
 const planned=planBoards(minute,companies)
 originalReads+=advance(minute,baseline,planned,[])
 newReads+=advance(minute,candidate,planned,standbyBoards(minute,companies,planned))
 if([360,520,600,720,840,994,1440].includes(i+1)){
  console.log([i+1,...counts(baseline),originalReads,...counts(candidate),newReads].join(','))
 }
}

// Stress only. Every tenth directory entry always fails. Sample the rolling
// 12-hour total every 30 minutes of day two, after one complete sweep.
const outages=new Set(Object.keys(sources).filter((k,i)=>i%10===0))
const states=['old','new'].map(mode=>({mode,values:new Map(),samples:[],attempts:0,day:new Set()}))
for(let i=0;i<2880;i++){
 const minute=start+i,at=minute*60000
 const planned=planBoards(minute,companies),extra=standbyBoards(minute,companies,planned)
 for(const state of states){
  const {values,mode}=state
  const keys=[...planned,...extra].flatMap(k=>[k,'fail-'+k])
  const stamps=keys.filter(k=>values.has(k)).map(k=>({k,v:values.get(k)}))
  const queue=refillBoards(planned,mode==='new'?extra:[],stamps,at)
  for(const k of queue){
   values.set(outages.has(k)?'fail-'+k:k,at)
   if(i>=1440){
    state.attempts++
    if(!outages.has(k))state.day.add(k)
   }
  }
  if(i>=1440&&i%30===0)state.samples.push(Object.keys(sources).filter(k=>values.get(k)>at-12*3600000).length)
 }
}
for(const {mode,samples,attempts,day} of states){
 console.log(mode,'day two with simulated outages', {attempts,unique:day.size,averageWithin12h:Math.round(samples.reduce((a,b)=>a+b,0)/samples.length)})
}
