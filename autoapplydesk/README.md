# AutoApplyDesk 0.24.0

Free, self-hostable job search and application tracker. No subscription, checkout or billing credentials. Infrastructure and external service charges depend on the host. Visit /demo without signing in. The demo uses sample data and does not connect to private APIs. Registration can be configured separately. This source archive defaults to invitations for self-hosting.

## Student workspace · 0.24

Chinese is the default. Use the upper-right language control to switch to English. The preference is shared by the public site and the app with a first-party cookie. Job titles, employer-provided text, names and saved values stay in the original language.

A student can start with one general PDF or assign separate DS, MLE and DA versions. When multiple versions are active, job-description skills carry more weight than role labels. If evidence is missing, show the basis and use a deterministic tie break. Previously saved PDFs remain in the library. Only active tracks and the current file participate. Search-only daily saves and bookmarks keep the chosen file. Changing the linked version on a saved job requires an explicit action. Existing cloud submission permits are still restricted to the approved PDF and are never expanded by matching. The Chrome helper names the file for manual attachment.

Publication labels use verified posting dates only. The default list mixes employers. Use newest-first for strict chronological sorting. Legacy installations create resume_tracks on first initialization without rewriting existing files or applications.


Students can import a searchable PDF, review the suggested contact information and choose a stage, roles, location and daily target. Saving a quick profile never creates a permit. Scheduled search saves recent matches for review. A student can edit search preferences separately or complete the full profile in Settings. Existing permits retain their controls.

Recommendations compare skill tags against public descriptions when cached, otherwise explicit title keywords. Missing evidence is not treated as a match. Scores are heuristic. An on-demand comparison fetches the current listing for review. The public enrichment task still reads at most five descriptions per run. Scheduled submission keeps the strict rules. Search-only profiles cannot prepare, queue or authorize a cloud submission.

Applications supports stage filters, outside job links, private notes with edit conflict protection, follow-up dates and CSV export. A current PDF is required for an outside record. Due dates use the local calendar on the device. They do not send messages. The weekly UTC report remains separate. Demo edits only live in memory. A local PDF in the demo changes sample skill matches only.

The Chrome helper uses activeTab and session storage. Open a selected job, expand Autofill and use the extension on the desk before opening the exact employer form. The first version supports selected Workday, Greenhouse, Ashby and Lever pages. Review the blanks before filling. The 15-minute packet is cleared on demand, on browser shutdown or on subsequent expiry checks. Run python3 scripts/helper.py before packaging changes to the extension.

On upgrade the schema-0230 initializer adds tracker_notes and job_skills. Both depend on existing records and cascade on deletion. Back up the target and rehearse on a clone. Rolling back code leaves those separate tables intact. New offer and rejected statuses may be unknown to older clients.

## Fresh data jobs

Open Fresh data jobs from Overview or Jobs. The search covers analyst, data science, data engineering and ML roles across connected boards, including employer-site applications and previously viewed openings. Skips and application history still apply. Auto-apply, a mailbox and a resume are optional for browsing. Workday and SmartRecruiters link directly to the employer. Clicking a link never creates a submission record.

When an entry-level query has no exact results, Fresh data jobs separately labels related jobs without a level in the title. Check experience requirements on the listing. All other search filters still apply. This never changes any profile or application decision.

Workday checks at most two recent detail pages per board refresh, with one extra targeted search if the broad first page is truncated and lacks data analysts. A listed and open US requisition must match its URL, ID, title, relative posting day and calendar date. For age limits the earliest possible midnight is used. Today and yesterday use calendar dates, with UTC dates for timestamps. Newly found undated openings are listed separately. The original posting time can remain unknown. Every five minutes up to three free slots within the existing six-board refresh can revisit undated Workday analyst and data science listings. Each board has a six-hour cooldown in this supplementary pass.

## Local development

Use Node 24 or newer with node:sqlite, npm and Python 3. Run these commands in the extracted source directory.

    npm ci
    npm test
    npm run db:local
    npm run dev -- --port 8792

Open http://127.0.0.1:8792/demo for sample data. For a fresh local workspace, use node scripts/invite.mjs --local /tmp/desk-key-new with an unused private path. Keep the key outside the project. Run npm run test:local from another terminal with the local server running and a disposable database. The integration suite creates test accounts. Use fixtures for dispatch tests. Never aim tests at an employer or a live user database.

### Offline Ashby panel tests

Use a disposable prefix to run the DOM fixtures without changing the production dependency tree. The fixtures use synthetic applicant details and an in-memory file. They make no employer requests.

    fixture_dir=$(mktemp -d)
    npm install --prefix "$fixture_dir" --ignore-scripts --no-save jsdom@26.1.0
    NODE_PATH="$fixture_dir/node_modules" node --test tests/ashby-panel.dom.mjs

### Final checks and scheduled replacements

If the final page check positively identifies a stop before the submit click, the job stays in review and the scheduler can consider a different eligible job. A lost browser response after reservation still occupies a slot and cannot be retried automatically. A review record does not imply that the résumé was never attached. Site confirmation and email receipts are counted separately.

For a second run of the replacement case against a disposable local D1 database, use the installed Wrangler dependency. The test creates a temporary configuration without production bindings.

    DESK_REFILL_D1=1 node --test --test-name-pattern='Late declaration' tests/dispatch.test.mjs

The optional Chromium suite requires a local Chromium executable and Playwright in a separate directory. It intercepts navigation, blocks external network access, and uses a synthetic applicant. Set CHROMIUM_BIN to the executable on your machine.

    browser_dir=$(mktemp -d)
    npm install --prefix "$browser_dir" --ignore-scripts --no-save playwright@1.62.1
    NODE_PATH="$browser_dir/node_modules" CHROMIUM_BIN=/usr/bin/chromium node --test tests/refill.chromium.mjs

### Public inventory counts

In /api/coverage, refreshed is a successful board read in the last day, including empty feeds. Employers counts distinct employer labels with indexed openings visible in the last 30 days and seen in the last day. The dated field requires a currently verified publication date, even when the original age is retained for duplicate protection. The dayEmployers and weekEmployers fields count each employer once per rolling window. The smallBoardEmployers, smallBoardDayEmployers and smallBoardWeekEmployers fields restrict these counts to boards with a reported feed size of 1–50. Unknown sizes do not qualify. Feed size measures recruiting volume. It does not establish headcount, applicant fit or form eligibility.

### Priority refresh reconciliation

The extra public refresh lane prioritizes recent non-senior analytics and machine-learning titles. Explicit senior/vice-president, internship and clearly unrelated domain titles do not keep employers in the priority pool. Explicit data roles in those domains remain candidates. Ordinary discovery and recommendation eligibility are unchanged. Every focus rebuild removes boards whose last qualifying observed role has disappeared, expired, lost its date verification or changed out of the priority family, while preserving the retained boards' attempts and read cooldown. Updates and pruning are transactional and older rebuilds cannot overwrite newer results. Run DESK_FOCUS_D1=1 node --test tests/focus.test.mjs for local D1 coverage.

### Board coverage replay

Run `node scripts/replay-coverage.mjs` for a deterministic offline comparison using the packaged directory and a simulated grant covering every supported company. The first pass assumes successful reads. The second pass simulates an outage at every tenth source. Neither pass measures live vacancies or submissions. Run `DESK_COVERAGE_D1=1 node --test tests/coverage.test.mjs` to verify the planner on a disposable local database.

The standard distributed scheduler preserves 12 rotating directory slots. In the other six slots, a successful refresh less than six hours old can yield to a board in the same selected company list with no successful refresh for at least eight hours. A standby board must have 1–50 listings in the directory snapshot and no recorded failure within a day. Within the same lookahead window and refresh class, boards with more listings in that snapshot come first. Equal volumes keep the prior rotation order. Every directory entry still receives a regular scan. Volume has no effect on the publication date, job eligibility or submission order. This measures listing volume only. The normal rotation still checks failed sources. The scanner checks up to 12 standby boards through the existing metadata query. It can use previously idle slots, so actual reads may increase even though the 18-board cap stays fixed. The low-budget and high-capacity rotations are unchanged.

## Deploy your own instance

1. Review src/google.mjs and src/worker.mjs. Replace the canonical app and preview hosts with domains you control. Review links and operator contacts in public/index.html, public/desk.mjs, public/privacy.html, the remaining public files and host-specific tests. Use your own brand and privacy notice.
2. Authenticate Wrangler to your own account. Run npx wrangler d1 create autoapplydesk-beta and replace the placeholder database_id in wrangler.jsonc. Initialize a NEW database with npx wrangler d1 execute autoapplydesk-beta --remote --file schema.sql after checking the target. For an existing database, back it up, check older migrations against its schema and test on a clone. Version 0.21 adds tables and indexes lazily on startup.
3. Run npx wrangler queues create autoapplydesk-tasks and configure the Worker domain, assets, D1, Queues and browser bindings. Adjust the names in wrangler.jsonc and scripts if needed. Review the per-minute cron, browser usage and spending controls before deployment.
4. Configure a Google OAuth web client with the callback /api/callback on the exact served origin. Store GOOGLE_ID, GOOGLE_SECRET and MAIL_KEY with npx wrangler secret put for each name. Generate a private 32-byte key with openssl rand -hex 32 and protect backups. Losing that key prevents decryption of linked tokens. Google access, scopes and verification are separate from app invitations.
5. Set ADMIN_HASH privately to the SHA-256 hex digest of the normalized lowercase verified operator email. Optional BETA_USERS is a comma-separated list of email digests. With SIGNUP set to invite, use Operations & invitations to grant access. Share invitations yourself. Only set SIGNUP to open after reviewing OAuth access, privacy obligations, abuse controls and capacity.
6. Run python3 scripts/release.py to produce the downloadable source. Inspect its contents, including any new files you added. The script strips operator configuration, it cannot detect every secret in custom code. Use npx wrangler deploy --dry-run, then npm run deploy after checking the target and bindings. Verify /api/health after the first scheduled probe, /api/coverage and the operator dashboard. Maintain a rollback version and test restoration before onboarding users.

## Scope and operation

- The directory counts boards. Active employers and recently published openings are separate measurements. Search favors the first 24 hours. Scheduled submission requires an active grant and prioritizes verified dates under seven days. Known older postings stay out. Graduate data applicants can explicitly opt into a backup for openings without a publication date after dated matches run out. The opening must be live and first seen less than seven days ago. Its actual age remains unknown.
- Select Expand to data roles in Auto-apply for broader graduate data matching, including minimum experience below three years. Specialized analyst openings require clear data duties. A missing sponsorship policy is distinct from a stated restriction. Finish on employer sites provides a link, saved answers and the resume for manual steps. Opening an employer form does not count as a submission.
- Lever lists sometimes omit the publication timestamp. Every complete board refresh can check at most two relevant public detail pages, preferring recently created listings. The creation time only orders lookups. An exact posting URL, application link and matching JobPosting title and datePosted are required for the fallback. An undated result requires the separate backup checks. Conflicting evidence blocks it. Date-only listings use midnight in UTC+14 as the earliest possible publication instant. This can exclude some borderline openings. The CSV reports this conservative bound. A scheduled Lever attempt must reverify the same publication instant before starting the browser.
- Lever checks rotate across unseen roles before retries. Up to 128 public records per board are kept with the latest complete snapshot. A verified date can be reused for less than 24 hours only if the opening ID, title, location and URL are unchanged. Failed checks cool down for an hour and confer no eligibility. Older attempts inform lookup order for at most seven days. A withdrawn opening loses the cached lookup. The original earliest posting age and application history remain in force. This adds one indexed read per Lever refresh and at most one extra write to the existing board transaction.
- For dynamic Ashby panels the title, active tab, job URL and required system fields must agree. Only name, email, résumé and exact required LinkedIn, GitHub or portfolio URL fields are supported. Optional URL and “Anything Else” fields stay blank. Other questions, verification and consent stop processing. A fresh authorization check precedes attachment and a guarded reservation precedes any final click. The adapter requires the file digest and field values to match and a distinct positive confirmation after the form disappears. A missing confirmation never counts as success.
- Greenhouse, Ashby and Lever support selected hosted forms. Employers can change their requirements. Unknown answers, personal declarations, identity checks and challenges can require a human. Installation instructions for the optional Workday helper are in workday-helper/README.txt. The user reviews fields, uploads and submits on Workday.
- Local similarity suggestions are for review. Tailoring reorders existing resume bullets and prepares a letter draft in the browser. Review before exporting. Scheduled submissions use the approved resume. Gmail outcome tracking is optional and matching can miss messages. Submitted, receipt and manual counts measure different things.
- Optional matching for Data Analyst uses a related title, a named tool and work such as querying data, producing dashboards or measuring experiments. It uses deterministic rules, with the current posting checked again before a form can be submitted. Existing grants retain their original scope unless their owner opts in. Related roles with restrictions remain visible in Jobs. Job description checks are shared across workspaces. The production worker stores short labels only.
- The description option also covers a limited set of entry and reversed titles such as Analyst I, Early Career Analyst and Junior Analyst, Sales Operations. These require an explicit analytical task plus SQL or a recognized BI tool. A recognized specialty on either side of Data Analyst (for example Product Data Analyst or Data Analyst – Product) requires the same opt-in and description check, including for an older profile. The unqualified Data Analyst title remains a direct match. Negated sentences cannot supply tools or tasks. A conservative check can miss valid work when a sentence mixes affirmative and negative requirements. No new grant or expiry is written. Job age, restrictions, prior applications and skips are independent filters.
- Run `DESK_REFILL_D1=1 node --test --test-name-pattern='Analyst I requires' tests/dispatch.test.mjs` for a disposable local D1 check of the analyst filters and the final description recheck.
- Each minute one public queue task can revisit up to six additional active employers and inspect up to five public descriptions. Coverage reports these successful revisits, reads and matches as daily activity, not unique applications. The extra task uses no personal data. An eligible active source has a one-hour cooldown. With Queues enabled the standard scanner selects 12 directory boards and up to six more from active grants per minute. It rotates through enabled workspaces and fills unused places with public boards. An authorization change alters the refresh mix without giving the scanner permission to send applications. Recently refreshed sources can be skipped.
- Scheduling uses minute slots, per-account claims and queue consumers. Watch search, dispatch and consumer heartbeats. The global daily browser start limit is a usage guard. Browser seconds are estimates and exclude other resource charges. The deployment still shares a D1 database. Mock volume and duplicate-delivery tests cannot guarantee a daily success count or production capacity.
- Run python3 scripts/release.py after source changes. Regenerate public/Workday-Helper.zip from workday-helper when changing the extension. Keep credentials, downloaded resumes, mail, databases and logs out of public files and source control.

## Attribution

Original code is MIT licensed, see LICENSE. Preserve the directory attribution and CC BY 4.0 notices in public/sources.txt, PDF.js license in public/pdfjs-license.txt and applicable dependency licenses. The code license conveys no rights to third-party brands, job descriptions or applicant information. No production database, keys or live posting snapshot is distributed.
