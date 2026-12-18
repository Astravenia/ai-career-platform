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
CREATE INDEX IF NOT EXISTS job_seen ON jobs(seen);
-- Legacy rows have no trustworthy publication date. Fill those at the next board sync.
INSERT OR IGNORE INTO posting_meta(id,company,fingerprint,first_seen,last_seen)
 SELECT id,company,'',seen,seen FROM jobs;
