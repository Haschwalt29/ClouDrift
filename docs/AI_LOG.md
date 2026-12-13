# AI development log (Code0)

This is the working record of how I used the **Code0** VS Code extension to build ClouDrift. The README summarises the five main uses; this file has the detail.

## Setup and workflow

- **Tool:** Code0 in VS Code, provider: [PROVIDER].
- **Workflow:** Code0 proposes a plan, I approve it, it runs the tasks. One feature branch per task, merged to `main` by pull request before the next one started.
- **Rule I followed every time:** I read the generated code and ran it myself before merging. Code0's own "verified" claims were not treated as evidence; several times its tests passed while the behaviour was wrong.
- **Other tools:** I used Claude for planning, for the seed script, and as a second opinion while debugging (including drafting the replacement anomaly detector in Entry 3, which I then read, tested and rewrote parts of). GitHub Copilot was used occasionally for autocomplete.

## Summary

| # | Task | What the verification caught |
|---|---|---|
| 1 | Auth and data models | Nothing wrong in the code. Stored hashes, same-message 401s and no hash leakage confirmed. |
| 2 | CSV upload and validation | MIME filter rejected every valid CSV (400). |
| 3 | Anomaly and waste detection | Detector could never flag a spike (current day was in its own baseline). |
| 4 | Analytics API | Response shape deviated from the contract (`byDay`, `byTeam`, `rule`, severity missing). |
| 5 | React dashboard | Code0 ran nothing; I tested the flows in the browser. |
| 6 | API integration tests | Real rounding inconsistency between `totalCost` and `byService`. |

---

## Entry 1: Authentication and data models

**Phase:** 2, models and authentication (branch `feat/auth`)

**Task:** Add the User, Upload and BillingRecord Mongoose models, register/login endpoints with JWT, request validation and an auth middleware to the Express backend.

**Prompt (short version):** A fully specified brief: three models and their fields, a compound index on BillingRecord (user, date, service), register and login with bcrypt and a 7-day JWT, 409 for duplicate emails, one generic 401 for wrong email or password, zod validation returning field-level 400s, a `requireAuth` middleware, and explicit instructions not to add extra features.

**What Code0 produced:** The three models, auth controller and routes, validation middleware, auth middleware, and route mounting in `app.js`.

**What I verified (against the running server with curl, and in Atlas):**
- Register returns 201 with a token and email.
- Registering the same email again returns 409 "Email already registered" rather than crashing.
- Login with valid credentials returns 200 with a token.
- An invalid email and a 5-character password return 400 with per-field details.
- A wrong password and an unknown email both return 401 with the identical message, so accounts cannot be enumerated.
- No response contains `passwordHash`, and the stored passwords in MongoDB Atlas are bcrypt hashes (`$2b$10$...`), not plain text.
- Protected routes returning 401 without a token and working with a valid one is covered later by the integration tests (Entry 6).

**What I changed or rejected:** Nothing in the auth logic; the output matched the spec. Problems this phase were workflow, not code: Code0 created its own branches and the second branch was cut from `main` before the first was merged, which tangled the history, so I recreated the repository and from then on kept strictly one branch at a time, merged first.

**Outcome:** Auth works end to end against MongoDB Atlas and was merged to `main` via pull request.

---

## Entry 2: CSV upload and validation

**Phase:** 3, ingestion (branch `feat/csv-upload`)

**Task:** `POST /api/uploads`: accept a CSV file, validate every row, save the valid rows as billing records, and report exactly which rows were rejected and why.

**Prompt (short version):** Required headers `date`, `service`, `cost`; optional `usage_type`, `usage_quantity`, `team`, `environment`; per-row validation with zod (ISO date, non-empty service, cost >= 0); valid rows saved and invalid rows returned as `{ line, field, message }` capped at 20; a 400 for missing columns, no file or a non-CSV file; 5 MB limit; multer with memory storage.

**What Code0 produced:** `services/csvParser.js` (csv-parse plus zod), the upload controller, and the route.

**What I verified (curl against the running server, then in the browser):**
- Good file: 201, `rowCount` 3.
- Mixed file: 201, `rowCount` 1, `rejectedCount` 3, with errors on lines 2, 3 and 4.
- File missing a required column: 400 with "Missing required column(s): cost".
- No token: 401. No file: 400. A non-CSV file (`README.md`): 400.

**What I caught:** On the first run every valid CSV was rejected with 400. The multer filter only accepted the MIME type `text/csv`, but some clients (including curl and some browsers on Windows) send `application/octet-stream` or `application/vnd.ms-excel`. I confirmed the diagnosis by forcing `type=text/csv` on the same file, which returned 201, then had Code0 widen the filter. I also flagged a confusing date error ("expected date, received Date"), which now reads "Invalid date (expected YYYY-MM-DD)".

**Outcome:** All upload cases behave as specified. Merged via pull request.

---

## Entry 3: Anomaly detection and waste rules (with correction)

**Phase:** 4, analytics engine (branch `feat/analytics-engine`)

**Task:** Pure functions for per-service cost anomaly detection (rolling z-score) and waste rules (untagged spend, zero-usage spend), with Jest unit tests.

**Prompt (short version):** Specified the algorithm: baseline of the previous 7 days excluding the current day, z-score threshold 3, `minHistory` 5, `minAbsIncrease` 1, a floor on the standard deviation for flat series, upward spikes only, severity levels, and a list of test cases.

**What Code0 produced:** First pass: `anomaly.js`, `wasteRules.js` and 21 passing tests. It did not follow the spec (it returned every point with a boolean flag, used a field called `value`, and had no `minHistory`, `minAbsIncrease` or std floor). A second pass added input validation but kept the other deviations.

**What I verified:** The tests passed, so I tested the behaviour directly. A series of ten days at $10 followed by a day at $80 was **not flagged**: `mean 24, stdDev 28, zScore 2, anomaly false`. The code scored each day against a window that included the day itself, which caps the possible z-score at about sqrt(n-1), 2.0 for a window of 5, so a spike could never reach the threshold of 3. The detector also rejected `YYYY-MM-DD` date strings, which is what the database layer produces.

**What I changed or rejected:** Rewrote the detector so the baseline is only the previous days, added the std floor (flat histories no longer divide by zero or hide spikes), `minHistory`, `minAbsIncrease`, severity levels, and `cost` as the field name with date-string support. Replaced the tests with 25 cases covering flat series, flat-then-jump, severity, small jumps, short history, drops, the baseline excluding the current day, unsorted input, option overrides and input validation. Waste rules from Code0's version were kept.

**Outcome:** 25 of 25 detector tests pass. Merged via pull request.

---

## Entry 4: Analytics API endpoints

**Phase:** 5, analytics API (branch `feat/analytics-api`)

**Task:** Authenticated endpoints that turn stored billing records into insights: `GET /api/analytics/summary`, `/anomalies` and `/waste`, plus a pure daily-series helper that fills missing days with zero.

**Prompt (short version):** Specified the three endpoints and their response shapes, per-user scoping with an explicit `ObjectId` cast (aggregate pipelines don't cast ids), query validation with zod, the 20% untagged and $5 zero-usage thresholds, and a unit-tested `buildDailySeries` helper that reuses the existing detector and waste modules.

**What Code0 produced:** `services/series.js` with 13 tests, the analytics controller and routes, and the route mount. A second small task added `byDay` and `byTeam` to the summary and reshaped the waste findings.

**What I verified (against seeded data, 60 days x 7 services, 420 records):**
- Anomalies: exactly the two planted spikes (EC2 on 2026-11-27 and Lambda on 2026-12-08), both `high`, and no false positives.
- Waste: untagged spend 24.0% ($480.23) and ElasticIP with zero usage ($30.07), with readable messages.
- Summary: total $2,000.29 over 420 records.
- User isolation: a second user sees only their own 11 records and $93.60, not the demo user's 420.
- No token gives 401, and a malformed date gives 400.

**What I changed or rejected:** The first version returned `/summary` without `byDay` and `byTeam`, and waste findings used `type` instead of `rule`, had no severity and had bare messages. I fixed this with a follow-up prompt and re-verified against the contract.

**Outcome:** All three endpoints work end to end. Merged via pull request.

---

## Entry 5: React dashboard

**Phase:** 6, frontend (branch `feat/dashboard`)

**Task:** Frontend with login/register, protected routes, CSV upload with row-error feedback, and a dashboard showing totals, a daily spend chart, cost by service and team, anomalies and waste findings.

**Prompt (short version):** The exact API contract for every endpoint (request and response shapes), the page and component structure, auth handling with an axios interceptor (token in localStorage, redirect on 401), loading, error and empty states, and plain CSS with no UI libraries.

**What Code0 produced:** `api.js`, `Auth.jsx`, `Dashboard.jsx`, small presentational components (`StatCard`, `EmptyState`, `Section`), routing in `App.jsx`, and `index.css`. It ran nothing, so its own verification was by reading the code only.

**What I verified (in the browser against the running API):**
- With the demo account, the dashboard shows the daily chart with both planted spikes, two High anomalies (EC2 and Lambda) and both waste findings, matching the API responses.
- Uploading `sample-good.csv` shows "3 rows imported, 0 rejected" and the totals update.
- Uploading `sample-bad.csv` shows "1 rows imported, 3 rejected" with line-numbered reasons for lines 2, 3 and 4.
- A small account with no spikes or waste shows clean "No anomalies detected" and "No waste findings" empty states.
- When the API was not running, the login page showed a readable "Cannot reach the server" error instead of failing silently.

**What I changed or rejected:** Nothing in the code at this stage. Two things I noticed and left for later: the upload result banner is green even when rows were rejected, and uploading the same file twice duplicates its records.

**Outcome:** The full flow works end to end locally. Merged via pull request.

---

## Entry 6: API integration tests

**Phase:** Testing (branch `test/api-integration`)

**Task:** Supertest integration tests through the real Express app against a real MongoDB: auth (register, login, duplicates, validation, same 401 message), protected routes, CSV upload (good, bad rows, missing columns, missing file), per-user analytics isolation, and an 8x anomaly spike.

**What Code0 produced:** `server/tests/api.integration.test.js` (9 tests, 47 in the whole suite).

**What went wrong and what I did:** `mongodb-memory-server` failed with a driver-metadata handshake error ("Missing required sub-document 'driver'"), even after pinning an older `mongod` version and updating mongoose. I stopped debugging and ran the tests against a separate Atlas database, `cloudrift_test`, with a guard that aborts unless the database name ends in `_test`, so the suite can never touch real data.

**Bug the tests caught:** `totalCost` was rounded in JavaScript (120.125 becomes 120.13) while `byService` was rounded by Mongo's `$round` (120.125 becomes 120.12), so the headline total and the breakdown could disagree by a cent. I kept the failing assertion unchanged and had Code0 remove `$round` and apply one shared JS rounding helper to every money value.

**Outcome:** 47 of 47 tests passing across 4 suites. Merged via pull request.