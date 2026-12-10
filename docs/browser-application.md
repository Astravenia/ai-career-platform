# Browser-first application assistant (MVP)

The candidate-facing product uses a Chrome Manifest V3 extension rather than employer-issued API keys. Initial adapters target top-level Lever hosted application forms and Greenhouse hosted job pages; live-site compatibility must be verified, and hidden, ambiguous, custom, and sensitive fields are deliberately skipped.

## Local test

1. Use Node 18+ for `node --test tests/*.test.mjs`.
2. Run `python3 -m http.server 8765 --bind 127.0.0.1` at the repository root.
3. Open Chrome at chrome://extensions, enable Developer mode, choose Load unpacked, and select the repository's `extension/` directory.
4. Open http://127.0.0.1:8765/extension/demo.html. Click the extension; scan; enter fictional contact details; optionally choose a test PDF; approve and fill. Manually answer the demo work-authorization question. Click Submit local demo. The page generates a fictional receipt without sending a network request.

## Real application

On a permitted supported employer site, the candidate opens the application form, clicks Scan, supplies their truthful profile and exact selected PDF, checks consent, and clicks Fill. Existing input values are not overwritten. The extension only targets a single recognizable form. Custom questions, screening answers, CAPTCHA, login, cross-origin iframes, and unsupported upload widgets require manual handling. Inspect all fields and verify the file was accepted, then submit on the site yourself. Do not use on sites that forbid automation. No automatic live submit or unattended batch applications are enabled in this MVP.

The popup may close when interacting with the page; re-open and scan if necessary. Tracker export is a metadata prototype: posting URL, PDF filename/hash for attachments actually filled, time and state, not the file contents. Manual confirmation is not an employer receipt. No persistent applicant profile or PDF is stored by the extension, though the employer site may receive data when the page is filled. No backend, LLM or API key needed. The demo is the only enabled automatic submit target.

## Next milestones

- Verify and expand supported form variants with permitted test sites and a real browser QA matrix.
- Persist a candidate-controlled profile, add user-selected resume versions and integrate exact PDF snapshots with the main tracker.
- Add permitted job discovery, application queue, deduplication before submission, and receipt-based confirmation.
- Enable real auto-submit only for supported sites that permit it, with clear user authorization, reliable validation, and no bypass of site protections. Add AI tailoring using verified candidate facts.

License decision and mandatory branch protection still pending.
