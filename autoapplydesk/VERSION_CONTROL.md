# Source history and releases

AutoApplyDesk is maintained in the `autoapplydesk/` subdirectory of Astravenia/ai-career-platform. The history starts from a byte-verified, publicly downloadable 0.22.1 source snapshot. Eight subsequent commits reproduce the sanitized development candidates saved on December 15, 2026. Release notes document local validation and its limits. These commits do not assert deployment, applicant eligibility, employer submission or email confirmation.

Use `autoapplydesk/development` for the reviewed development source. Check its head and any open changes before editing. Use a distinct topic branch for concurrent work, and submit changes for review. The existing repository's main branch and other feature branches are preserved. `autoapplydesk/production-0.22.1` records the imported published baseline; it must not be interpreted as proof of the currently deployed Worker identity.

## Validate and release

Run Node 24 or newer and npm ci, npm test, and the isolated local database/Worker tests described in README.md. Run the release builder to rebuild the public archive. Keep candidate notes with test results, source hash, known limitations and the next bottleneck.

For deployment, reconcile the actual operator release pointer and the active Cloudflare revision before applying a change. Preserve the existing queue, access policy, grant settings, operator configuration, and previous rollback revision. Confirm the source and health/coverage endpoints after deployment. GitHub synchronization alone does not deploy the application.

Keep private configuration in an operator-controlled file outside the repository (or an ignored local configuration file) and use explicit configuration arguments when building/deploying. The checked-in wrangler.jsonc is a sanitized example with placeholder bindings. Do not paste deployment IDs, secrets, credentials, account state, resumes, mailbox contents, private exports or user grants into this public repository. Review staged contents before every commit. Do not commit generated source bundles, runtime database files or test login keys. Use only synthetic applicant fixtures for automated regression.
