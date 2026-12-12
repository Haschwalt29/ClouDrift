## Entry 1: Authentication and data models

**Phase:** 2, models and authentication (branch `feat/auth`)
**Tool setup:** Code0 in VS Code, with GitHub Copilot as the model provider

**Task:** Add the User, Upload and BillingRecord Mongoose models, register/login endpoints with JWT, request validation and an auth middleware to the Express backend.

**Prompt (short version):** Gave Code0 a fully specified brief: three models and their fields, a compound index on BillingRecord (user, date, service), register and login with bcrypt and a 7-day JWT, 409 for duplicate emails, a single generic 401 for wrong email or password, zod validation returning field-level 400s, a `requireAuth` middleware, and explicit instructions not to create branches, commit, or add extra features.

**What Code0 produced:** The three models, auth controller and routes, validation middleware, auth middleware, and the route mounting in `app.js`.

**What I verified (manually, against the running server with curl):**
- Register returns 201 with `{ token, email }`.
- Registering the same email again returns 409 "Email already registered" instead of crashing.
- Login with valid credentials returns 200 with a token.
- An invalid email and a 5-character password return 400 with per-field error details.
- No response contained `passwordHash`.
- [ ] Wrong password and unknown email both return the same 401 "Invalid credentials". (Add the result once tested.)
- [ ] A protected test route returns 401 without a token or with a bad token, and 200 with a valid one. (Add the result once tested.)
- [ ] Stored passwords in MongoDB Atlas are bcrypt hashes, not plain text. (Add the result once checked.)

**What I changed or rejected:** [Write what you edited or fixed after reading the generated code, or "Nothing, the output matched the spec" if that's true.]

**Outcome:** Auth works end to end against MongoDB Atlas and was merged to `main` via pull request.

## Entry 3: Anomaly detection and waste rules (with correction)

**Phase:** 4, analytics engine (branch `feat/analytics-engine`)
**Tool setup:** Code0 in VS Code, provider: [Copilot / OpenRouter, whichever was selected]

**Task:** Pure functions for per-service cost anomaly detection (rolling z-score) and waste rules (untagged spend, zero-usage spend), with Jest unit tests.

**Prompt (short version):** Specified the algorithm: baseline of the previous 7 days excluding the current day, z-score threshold 3, `minHistory` 5, `minAbsIncrease` 1, a floor on the standard deviation for flat series, upward spikes only, severity levels, and a list of test cases.

**What Code0 produced:** First pass: `anomaly.js`, `wasteRules.js` and 21 passing tests. It did not follow the spec (returned every point with a boolean flag, used a field called `value`, no `minHistory`, `minAbsIncrease` or std floor). A second pass added input validation but kept the other deviations.

**What I verified:** The tests passed, so I tested the behavior directly. A series of ten days at $10 followed by a day at $80 was **not flagged**: `mean 24, stdDev 28, zScore 2, anomaly false`. The code scored each day against a window that included the day itself, which caps the possible z-score at sqrt(n-1) (2.0 for a window of 5). The detector also rejected `YYYY-MM-DD` date strings, which is what the database layer produces.

**What I changed or rejected:** Rewrote the detector to use only the previous days as the baseline, added the std floor (flat histories no longer divide by zero or hide spikes), `minHistory`, `minAbsIncrease`, severity levels, and `cost` as the field name with date-string support. Replaced the tests with 25 cases covering flat series, flat-then-jump, severity, small jumps, short history, drops, the baseline excluding the current day, unsorted input, option overrides and input validation. Mutation check: putting the current day back into its baseline makes [N] tests fail, as intended. Waste rules kept from Code0's version for now.

**Outcome:** 25 of 25 tests pass. [Merged via PR.]

## Entry 4: Analytics API endpoints

**Phase:** 5, analytics API (branch `feat/analytics-api`)
**Tool setup:** Code0 in VS Code, provider: [Copilot / OpenRouter, as selected]

**Task:** Authenticated endpoints that turn stored billing records into insights: `GET /api/analytics/summary`, `/anomalies` and `/waste`, plus a pure daily-series helper that fills missing days with zero.

**Prompt (short version):** Specified the three endpoints and their response shapes, per-user scoping with an explicit `ObjectId` cast (aggregate pipelines don't cast ids), query validation with zod, the 20% untagged and $5 zero-usage thresholds, and a unit-tested `buildDailySeries` helper that reuses the existing detector and waste modules.

**What Code0 produced:** `services/series.js` with 13 tests, the analytics controller and routes, and the route mount. A second small task added `byDay`/`byTeam` to the summary and reshaped the waste findings.

**What I verified (against seeded data, 60 days x 7 services, 420 records):**
- Anomalies: exactly the two planted spikes (EC2 and Lambda), both `high`, and no false positives.
- Waste: untagged spend 24.0% ($480.23) and ElasticIP with zero usage ($30.07), with readable messages.
- User isolation: a second user sees only their own 11 records and $93.60, not the demo user's 420.
- No token gives 401, a malformed date gives 400.
- Full test suite: 38 tests passed before the follow-up change. [update after the final run]

**What I changed or rejected:** The first version returned `/summary` without `byDay`/`byTeam` and waste findings with `type` instead of `rule`, no severity and bare messages; fixed with a follow-up prompt. [Add anything else you caught.]

**Outcome:** All three endpoints work end to end and were merged via pull request.