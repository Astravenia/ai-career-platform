PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS accounts(
 id TEXT PRIMARY KEY, login_hash TEXT NOT NULL UNIQUE, created INTEGER NOT NULL,
 prefs TEXT, current_pdf TEXT, enabled INTEGER NOT NULL DEFAULT 0, live INTEGER NOT NULL DEFAULT 0,
 revision INTEGER NOT NULL DEFAULT 0,last_run INTEGER DEFAULT 0,run_state TEXT,lease_until INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_user ON sessions(uid);
CREATE TABLE IF NOT EXISTS pdfs(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,filename TEXT NOT NULL,sha TEXT NOT NULL,body BLOB NOT NULL,created INTEGER NOT NULL, skills TEXT NOT NULL, UNIQUE(uid,sha));
CREATE INDEX IF NOT EXISTS pdf_user ON pdfs(uid,created);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,company TEXT NOT NULL,title TEXT NOT NULL,location TEXT NOT NULL,url TEXT NOT NULL,seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS applications(
 id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 job TEXT NOT NULL,pdf TEXT NOT NULL REFERENCES pdfs(id), company TEXT NOT NULL,title TEXT NOT NULL,location TEXT NOT NULL,url TEXT NOT NULL,score INTEGER NOT NULL,
 status TEXT NOT NULL,channel TEXT NOT NULL,detail TEXT NOT NULL,receipt TEXT,
 created INTEGER NOT NULL,updated INTEGER NOT NULL,UNIQUE(uid,job));
CREATE INDEX IF NOT EXISTS user_history ON applications(uid,created);
CREATE TABLE IF NOT EXISTS test_receipts(app TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,sha TEXT NOT NULL,receipt TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,at INTEGER NOT NULL,trigger TEXT NOT NULL,summary TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS run_history ON runs(uid,at);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS google_accounts(sub TEXT PRIMARY KEY,uid TEXT UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS pending(id TEXT PRIMARY KEY,invite TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS dispatch ON accounts(enabled,last_run);
CREATE INDEX IF NOT EXISTS current_jobs ON jobs(seen);
CREATE TABLE IF NOT EXISTS identity(uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,email TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS flows(id TEXT PRIMARY KEY,kind TEXT NOT NULL,uid TEXT,sid TEXT,verifier TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS flow_expiry ON flows(expires);
CREATE TABLE IF NOT EXISTS mailbox(uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,email TEXT NOT NULL,secret TEXT NOT NULL,connected INTEGER NOT NULL,checked INTEGER DEFAULT 0,state TEXT DEFAULT 'linked',total INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS receipts(uid TEXT REFERENCES accounts(id) ON DELETE CASCADE, app TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE, evidence TEXT UNIQUE, at INTEGER);
CREATE TABLE IF NOT EXISTS permits(uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, revision INTEGER NOT NULL, pdf TEXT NOT NULL, companies TEXT NOT NULL, since INTEGER NOT NULL, expires INTEGER NOT NULL, limit_n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dispatches(app TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,rev INTEGER NOT NULL,stage TEXT NOT NULL,stamp INTEGER NOT NULL,answers TEXT,signature TEXT,mode TEXT);
CREATE INDEX IF NOT EXISTS dispatch_stages ON dispatches(stage,stamp);
CREATE TABLE IF NOT EXISTS diagnostics(id TEXT PRIMARY KEY,kind TEXT,stamp INTEGER,detail TEXT);
-- Keep opening identities after a board removes the last live link.
CREATE TABLE IF NOT EXISTS posting_meta(
 id TEXT PRIMARY KEY, company TEXT NOT NULL, opening TEXT, req TEXT, fingerprint TEXT NOT NULL,
 published INTEGER, edited INTEGER, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
 dated INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS by_opening ON posting_meta(company,opening);
CREATE INDEX IF NOT EXISTS by_req ON posting_meta(company,req);
CREATE INDEX IF NOT EXISTS by_fingerprint ON posting_meta(company,fingerprint);
CREATE TABLE IF NOT EXISTS recommendation_views(
 uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, job TEXT NOT NULL,
 shown INTEGER NOT NULL, skipped INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(uid,job)
);
CREATE INDEX IF NOT EXISTS seen_company ON applications(uid,company,job);
CREATE INDEX IF NOT EXISTS jobs_company_seen ON jobs(company,seen);
-- Legacy rows have no trustworthy publication date. Fill those at the next board sync.
INSERT OR IGNORE INTO posting_meta(id,company,fingerprint,first_seen,last_seen)
 SELECT id,company,'',seen,seen FROM jobs;

CREATE TABLE IF NOT EXISTS candidate_desks(
 uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
 first TEXT NOT NULL, last TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE,
 authorized INTEGER NOT NULL, transfer TEXT UNIQUE, expires INTEGER,
 UNIQUE(owner,email), CHECK(uid<>owner));
CREATE INDEX IF NOT EXISTS dispatch_user_stamp ON dispatches(uid,stamp);
CREATE INDEX IF NOT EXISTS app_state ON applications(status,updated);
CREATE INDEX IF NOT EXISTS inbox_due ON mailbox(checked);
CREATE INDEX IF NOT EXISTS task_expiry ON diagnostics(kind,stamp);
CREATE INDEX IF NOT EXISTS expired_runs ON runs(at);
CREATE TABLE IF NOT EXISTS mail_events(uid TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,app TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,kind TEXT NOT NULL,evidence TEXT UNIQUE NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(app,kind));
CREATE TABLE IF NOT EXISTS mail_options(uid TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,enabled INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites21(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);

-- Public vacancy metadata only
CREATE TABLE IF NOT EXISTS analyst_evidence(job TEXT PRIMARY KEY, title TEXT NOT NULL, checked INTEGER NOT NULL, retry INTEGER NOT NULL, evidence TEXT NOT NULL, risk TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS by_publish22 ON posting_meta(published);
CREATE INDEX IF NOT EXISTS by_checked22 ON analyst_evidence(checked);
CREATE TABLE IF NOT EXISTS focus22(board TEXT PRIMARY KEY, newest INTEGER NOT NULL, attempted INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS by_attempt22 ON focus22(attempted);
CREATE TABLE IF NOT EXISTS tracker_notes(app TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE, note TEXT NOT NULL, follow_up TEXT NOT NULL, version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS job_skills(job TEXT PRIMARY KEY REFERENCES analyst_evidence(job) ON DELETE CASCADE, checked INTEGER NOT NULL, tags TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS resume_tracks(pdf TEXT PRIMARY KEY REFERENCES pdfs(id) ON DELETE CASCADE, track TEXT NOT NULL);
