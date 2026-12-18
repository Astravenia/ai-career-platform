"""Offline query-plan check on fictional boards. No Cloudflare or customer data."""
import sqlite3
from pathlib import Path
db=sqlite3.connect(':memory:',cached_statements=0)
db.executescript((Path(__file__).resolve().parent.parent/'schema.sql').read_text())
N=11923
db.executemany('INSERT INTO jobs VALUES(?,?,?,?,?,?)',((str(i),str(i//5),'Analyst','Test','https://example.org',1000) for i in range(N*5)))
db.commit()
sql='DELETE FROM jobs WHERE company=? AND (seen<? OR (seen=? AND id NOT IN (SELECT value FROM json_each(?))))'
args=('431',1001,1001,'[]')
def measure():
    plan=db.execute('EXPLAIN QUERY PLAN '+sql,args).fetchall()
    steps=0
    def tick():
        nonlocal steps
        steps+=1
        return 0
    db.set_progress_handler(tick,1)
    removed=db.execute(sql,args).rowcount
    db.set_progress_handler(None,0)
    db.rollback()
    return steps,removed,plan[0][3]
after=measure()
db.execute('DROP INDEX jobs_company_seen')
db.commit()
before=measure()
print('SQLite',sqlite3.sqlite_version,'jobs',N*5,'before',before,'after',after)
assert before[1]==after[1]==5 and after[0]<before[0]/10
