# Career MVP

Run `python3 -m http.server 8000` in the repository root; open http://localhost:8000. Node 18+: `node --test tests/*.test.mjs`.

Implemented: manual job collection and deduplication, fictional sample jobs, keyword matching, deterministic ordering of original resume bullets, side-by-side preview, approval and exact resume/JD snapshots, manual tracker status history, JSON export and session clearing. No data transmitted, and no persistent browser storage; reload clears records. Export includes sensitive data and must be kept private.

Not implemented: real job feeds, LLM rewriting, PDF generation, automatic submission, accounts, database, or deployment. Next: authorized job APIs, evidence-grounded AI rewrite and diff validation, versioned PDF, secure persistence, and permitted application adapters with consent and confirmed receipts. No CAPTCHA bypass or credential storage in code. License pending.
