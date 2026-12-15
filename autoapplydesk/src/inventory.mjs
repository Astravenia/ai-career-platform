import {DAY,MAX_DAYS,AUTO_DAYS} from '../public/freshness.mjs'

// Retain the original age for deduplication. A stored timestamp on its own
// is not publication evidence when the latest source lost its date.
export function inventory(db,now){
 return db.prepare(`WITH active AS (
   SELECT j.company,substr(j.id,1,instr(j.id,':')-1) AS board,j.seen,
    CASE WHEN m.dated=1 AND m.published>0 AND m.published<=? THEN m.published END AS verified
   FROM jobs j JOIN posting_meta m ON m.id=j.id
   WHERE j.seen>? AND j.seen<=? AND coalesce(m.published,m.first_seen)>?
 ), boards AS (
   SELECT company,board,max(seen) AS synced,count(*) AS openings,count(verified) AS dated,
    count(CASE WHEN verified>? THEN 1 END) AS week,
    count(CASE WHEN verified>? THEN 1 END) AS day
   FROM active GROUP BY company,board
 )
 SELECT coalesce(sum(openings),0) AS openings,count(DISTINCT company) AS employers,
   coalesce(sum(week),0) AS week,coalesce(sum(day),0) AS day,
   coalesce(sum(dated),0) AS dated,max(synced) AS synced,
   count(DISTINCT CASE WHEN week>0 THEN company END) AS weekEmployers,
   count(DISTINCT CASE WHEN day>0 THEN company END) AS dayEmployers,
   count(DISTINCT CASE WHEN s.v BETWEEN 1 AND 50 THEN company END) AS smallBoardEmployers,
   count(DISTINCT CASE WHEN s.v BETWEEN 1 AND 50 AND week>0 THEN company END) AS smallBoardWeekEmployers,
   count(DISTINCT CASE WHEN s.v BETWEEN 1 AND 50 AND day>0 THEN company END) AS smallBoardDayEmployers
 FROM boards LEFT JOIN meta s ON s.k='size:'||board`)
 .bind(now,now-DAY,now,now-MAX_DAYS*DAY,now-AUTO_DAYS*DAY,now-DAY).first()
}
