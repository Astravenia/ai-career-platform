# AI Career Platform

An AI-powered platform for job discovery, intelligent matching, personalized resume tailoring, application automation, and end-to-end application tracking.

**Status:** Planning and initial development. Features below are proposed, not yet implemented.

## Product scope

- Job discovery: ingest authorized job sources, normalize listings, deduplicate, and filter by role, location, seniority, and user preferences.
- Intelligent matching: rank opportunities against verified candidate experience and explain the matching rationale.
- Resume tailoring: adapt wording, ordering, and emphasis to each job description without inventing qualifications, experience, or achievements.
- Resume preview: compare changes, generate ATS-friendly documents, retain version history, and let users approve the exact document.
- Application automation: submit applications only on supported, permitted platforms under user authorization; provide assisted workflows and manual checkpoints elsewhere.
- Application tracker: preserve company, job URL, job description snapshot, resume version, submission time, confirmation evidence, and status history. Distinguish prepared, attempted, and confirmed applications.
- Analytics: track response rates, interview conversion, and outcomes across job sources and resume versions.

## Proposed architecture

Next.js and TypeScript frontend; Python and FastAPI backend; PostgreSQL; background job workers; modular job-source and application adapters; provider-independent AI services; secure resume storage and PDF rendering.

Privacy and safety requirements include encrypted storage, access control, data deletion, minimal retention, no credentials in repositories, duplicate prevention, audit trails, and compliance with job-platform terms. User review is required for material factual changes and sensitive application questions.

## Roadmap

1. Build job ingestion, profile/resume data models, matching, and application tracker.
2. Add grounded resume tailoring, versioning, PDF preview, and approval.
3. Add permitted application integrations, confirmation logging, and retry controls.
4. Add notification integrations, career analytics, and production security hardening.

## Contributing

Open issues for proposals and submit changes through pull requests. Intended governance: at least one independent authorized maintainer review before merging to main; authors cannot approve their own PRs. Branch protection and team setup are pending verification. Do not commit personal resumes, credentials, or private applicant data.

## License

To be determined. Public visibility alone does not grant an open-source license.

Maintained by [Astravenia](https://astravenia.com).
