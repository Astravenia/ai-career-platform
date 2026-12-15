import {provider,sources} from '../public/catalog.mjs'
import {DAY,MAX_DAYS,AUTO_DAYS} from '../public/freshness.mjs'

// Retain the original age for deduplication. A stored timestamp on its own
// is not publication evidence when the latest source lost its date.
export async function inventory(db,now,breakdown=false){
 // Derive all channel totals from the same snapshot, without another table
 // scan. The compact per-board rows stay internal to the Worker.
 // These are raw title counts across levels before permissions, dedup or screening.
 const roles={dataAnalyst:'data analyst',dataScientist:'data scientist',businessAnalyst:'business analyst',operationsAnalyst:'operations analyst'}
 const counts=breakdown?Object.entries(roles).map(([k,v])=>",count(CASE WHEN verified>? AND instr(title,'"+v+"') THEN 1 END) AS "+k).join(''):''
 const detail=breakdown?',json_group_array(json_array(board,openings,dated,week,day)) AS byBoard'+Object.keys(roles).map(k=>',coalesce(sum('+k+'),0) AS '+k).join(''):''
 const summary=await db.prepare(`WITH active AS (
   SELECT lower(j.title) AS title,j.company,substr(j.id,1,instr(j.id,':')-1) AS board,j.seen,
    CASE WHEN m.dated=1 AND m.published>0 AND m.published<=? THEN m.published END AS verified
   FROM jobs j JOIN posting_meta m ON m.id=j.id
   WHERE j.seen>? AND j.seen<=? AND coalesce(m.published,m.first_seen)>?
 ), boards AS (
   SELECT company,board,max(seen) AS synced,count(*) AS openings,count(verified) AS dated,
    count(CASE WHEN verified>? THEN 1 END) AS week,
    count(CASE WHEN verified>? THEN 1 END) AS day${counts}
   FROM active GROUP BY company,board
 )
 SELECT coalesce(sum(openings),0) AS openings,count(DISTINCT company) AS employers,
   coalesce(sum(week),0) AS week,coalesce(sum(day),0) AS day,
   coalesce(sum(dated),0) AS dated,max(synced) AS synced,
   count(DISTINCT CASE WHEN week>0 THEN company END) AS weekEmployers,
   count(DISTINCT CASE WHEN day>0 THEN company END) AS dayEmployers,
   count(DISTINCT CASE WHEN s.v BETWEEN 1 AND 50 THEN company END) AS smallBoardEmployers,
   count(DISTINCT CASE WHEN s.v BETWEEN 1 AND 50 AND week>0 THEN company END) AS smallBoardWeekEmployers,
   count(DISTINCT CASE WHEN s.v BETWEEN 1 AND 50 AND day>0 THEN company END) AS smallBoardDayEmployers${detail}
 FROM boards LEFT JOIN meta s ON s.k='size:'||board`)
 .bind(now,now-DAY,now,now-MAX_DAYS*DAY,now-AUTO_DAYS*DAY,now-DAY,...(breakdown?Object.keys(roles).map(()=>now-DAY):[])).first()
 if(!breakdown)return summary
 const {byBoard,...totals}=summary
 const byChannel={}
 for(const [board,openings,dated,week,day] of JSON.parse(byBoard)){
  const channel=Object.hasOwn(sources,board)?provider(board):'other'
  const row=byChannel[channel]??={boards:0,openings:0,dated:0,week:0,day:0}
  row.boards++
  row.openings+=openings
  row.dated+=dated
  row.week+=week
  row.day+=day
 }
 const titles24h={}
 for(const k of Object.keys(roles)){
  titles24h[k]=totals[k]
  delete totals[k]
 }
 return {...totals,byChannel,titles24h}
}
