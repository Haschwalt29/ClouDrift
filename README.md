# ClouDrift

**Cloud-bill anomaly and waste tracker for small teams.**

Small teams get a cloud bill at the end of the month and find out about a runaway service or an untagged resource only after the money is gone. ClouDrift lets you upload billing data (CSV), and it shows where the money goes, flags days when a service's cost spikes abnormally, and points out likely waste: spend with no owner tag, and spend on resources with zero usage.

- Live app: https://clou-drift.vercel.app
- API health check: https://cloudrift-tfc3.onrender.com//api/health
- Demo login: `demo@cloudrift.dev` / `demo12345` (pre-loaded with 60 days of sample data containing two planted cost spikes)
- Note: the backend is on a free tier and may take about a minute to wake up on the first request.

## Screenshots

| | |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Dashboard overview](docs/screenshots/dashboard-overview.png) |
| ![Anomalies and waste](docs/screenshots/dashboard-insights.png) | ![Upload with row errors](docs/screenshots/upload-errors.png) |

## Features

- **Auth:** register and login with JWT (7-day expiry) and bcrypt-hashed passwords. A wrong password and an unknown email return the same message so accounts can't be enumerated.
- **CSV upload:** drag in a billing export. Valid rows are saved, and invalid rows are rejected with line-numbered reasons (for example "Line 2 · cost: must be >= 0"). A file missing required columns is rejected outright. Limited to 5 MB.
- **Spend analytics:** total cost, spend by service, by team, and a daily time series.
- **Anomaly detection:** flags days where a service's cost is far above its own recent baseline, with a severity level.
- **Waste detection:** untagged spend (no team) and spend on services with zero recorded usage.
- **Per-user data isolation:** every query is scoped to the logged-in user.
- **Dashboard:** charts (Recharts), tables, severity badges, and loading, error and empty states.

### CSV format

| Column | Required | Notes |
|---|---|---|
| `date` | yes | `YYYY-MM-DD` |
| `service` | yes | e.g. `EC2` |
| `cost` | yes | number, 0 or more |
| `usage_type` | no | |
| `usage_quantity` | no | used for zero-usage waste detection |
| `team` | no | blank counts as untagged |
| `environment` | no | |

Samples are in [`docs/`](docs/): `sample-good.csv`, `sample-bad.csv`, `sample-nocols.csv`.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React (Vite), React Router, Axios, Recharts, plain CSS |
| Backend | Node.js 22, Express, Mongoose |
| Database | MongoDB Atlas |
| Validation and security | zod, helmet, cors, bcryptjs, jsonwebtoken, multer, csv-parse |
| Testing | Jest, Supertest |
| Hosting | [Render (API), Vercel (client), MongoDB Atlas]  <!-- edit if different -->

## Architecture

```
React SPA (Vite)
   │  axios + Bearer JWT
   ▼
Express API ──► middleware: helmet, cors, morgan, JSON body, auth, zod validation
   │
   ├─ /api/auth        register, login
   ├─ /api/uploads     multer (memory) → csvParser (csv-parse + zod) → BillingRecord bulk insert
   └─ /api/analytics   summary, anomalies, waste (user-scoped Mongo aggregation)
   ▼
MongoDB Atlas: users, uploads, billingrecords (index: user + date + service)
```

Business logic lives in small pure modules under `server/src/services/` so it can be unit-tested without a database:

- `csvParser.js` parses and validates rows and returns line-numbered errors.
- `series.js` builds a gap-filled daily series per service.
- `anomaly.js` is the detector: a rolling z-score per service. The baseline is the **previous** N days and never includes the day being evaluated. Flat history uses a standard-deviation floor, and small absolute increases are ignored to avoid noise.
- `wasteRules.js` finds untagged and zero-usage spend.

Errors use one shape everywhere: `{ "error": { "message": "...", "details": [{ "field": "...", "message": "..." }] } }`.

## API

All routes except `/api/auth/*` and `/api/health` need `Authorization: Bearer <token>`.

| Method | Route | Description |
|---|---|---|
| GET | `/api/health` | liveness check |
| POST | `/api/auth/register` | `{ email, password }` → `201 { token, ... }`, `409` if the email exists |
| POST | `/api/auth/login` | `{ email, password }` → `200 { token, ... }`, `401` on bad credentials |
| POST | `/api/uploads` | multipart field `file` (CSV) → `{ uploadId, filename, rowCount, rejectedCount, rowErrors[] }` |
| GET | `/api/analytics/summary` | `{ totalCost, recordCount, byService[], byTeam[], byDay[] }`. Optional `from` and `to` (`YYYY-MM-DD`) |
| GET | `/api/analytics/anomalies` | `{ anomalies: [{ service, date, cost, expected, zScore, severity }] }` |
| GET | `/api/analytics/waste` | `{ findings[], totalUntaggedSpend, totalZeroUsageSpend }` |

## Getting started

**Prerequisites:** Node 22+, npm, and a MongoDB connection string (a free MongoDB Atlas M0 cluster works).

```bash
git clone https://github.com/Haschwalt29/ClouDrift.git
cd ClouDrift
```

### 1. Backend

```bash
cd server
npm install
cp .env.example .env     # then edit .env
```

`server/.env`:

```
PORT=5000
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>/cloudrift?retryWrites=true&w=majority
JWT_SECRET=<a long random string>
```

```bash
npm run seed    # optional: creates demo@cloudrift.dev with 60 days of sample data
npm run dev     # API on http://localhost:5000
```

### 2. Frontend

```bash
cd client
npm install
```

Create `client/.env`:

```
VITE_API_URL=http://localhost:5000
```

```bash
npm run dev     # app on http://localhost:5173
```

Log in with the demo account, or register a new one and upload one of the CSVs in `docs/`.

## Testing

```bash
cd server
npm test
```

47 tests in 4 suites:

- Unit tests: anomaly detection, daily series building, waste rules.
- API integration tests: Supertest through the real Express app against a real MongoDB, covering auth, protected routes, CSV upload (good rows, bad rows, missing columns, missing file), per-user data isolation, and an 8x spike being detected through the API.

The integration tests need `MONGO_URI` in `server/.env`. They use a separate database, `cloudrift_test`, and abort unless the database name ends in `_test`, so they can never touch real data.

## AI development experience (Code0)

I used the **Code0** VS Code extension (provider: [PROVIDER]) with a plan-then-approve workflow, one feature branch per task, merged via pull request before starting the next. Every output was run and checked before merging. The full log, including prompts, is in [`docs/AI_LOG.md`](docs/AI_LOG.md). The five main uses:

1. **Authentication.** Code0 generated the register/login controllers, JWT middleware and zod validation.
   *Verified by me:* exercised every path with curl (201, 409 duplicate, 400 validation with field details, 401 wrong password and unknown email returning the identical message). I checked in Atlas that stored passwords are bcrypt hashes and that no response contains the hash.
   *Outcome:* auth merged unchanged.

2. **CSV upload and validation.** Code0 built the multer route and the csv-parse + zod row validation with line numbers.
   *Verified by me:* tested good, partially bad, missing-column, empty and non-CSV uploads. **Bug found:** every valid CSV was rejected with 400, because the MIME filter only accepted `text/csv` and some clients send `application/octet-stream`. Confirmed by forcing `type=text/csv` (201), then had Code0 widen the filter. I also had a confusing date error message reworded.
   *Outcome:* all upload cases behave as expected.

3. **Anomaly and waste detection.** Code0 wrote the detector and waste rules plus tests.
   *Verified by me:* I worked through the maths and found a **real bug**: the detector included the current day in its own baseline, which caps the z-score at about sqrt(n-1), so an 8x spike scored only 2.0 and was never flagged. It also rejected date strings. I rewrote the detector so the baseline is the previous N days only, added a std-dev floor and minimum-history and minimum-increase gates, and wrote 25 tests including one that fails if the baseline ever includes the current day. Waste rules and series building from Code0 were kept.
   *Outcome:* on seeded data, exactly the two planted spikes are flagged and nothing else.

4. **Analytics API.** Code0 wrote the aggregation endpoints.
   *Verified by me:* checked responses against my contract on seeded data. `byDay` and `byTeam` were missing and waste findings used `type` instead of `rule` with no severity; I sent a follow-up prompt and re-verified. I confirmed one user cannot see another user's data, and that Mongoose `aggregate()` doesn't cast ids, so the user id must be wrapped in an `ObjectId` in `$match`.
   *Outcome:* correct totals ($2,000.29 over 420 records on the demo set) and user isolation.

5. **API integration tests.** Code0 wrote the Supertest suite.
   *Verified by me:* the in-memory MongoDB setup failed with a driver handshake error even after pinning versions, so I switched to a separate guarded `cloudrift_test` database. The suite then **caught a real bug**: `totalCost` was rounded in JavaScript (120.125 → 120.13) while `byService` was rounded by Mongo `$round` (120.125 → 120.12), so totals could disagree by a cent. I kept the failing assertion and had the rounding moved to one shared helper.
   *Outcome:* 47/47 passing.

Code0 also generated the React dashboard (auth pages, upload with row errors, charts, tables). I tested it in the browser against the live API, including empty, error and upload states.

**Other tools:** I also used Claude for project planning, the seed script and the rewritten anomaly detector, and GitHub Copilot occasionally for autocomplete. All code in this repo is code I have read, run and can explain.

## Known limitations

- No live cloud-provider integration: data comes from CSV upload or the seed script.
- Uploading the same file twice duplicates its records (no de-duplication yet).
- If a record insert fails after the upload record is created, an orphaned upload row remains.
- Anomaly `window` and `threshold` are code defaults, not query parameters.
- No password reset or email verification.
- The free-tier backend sleeps when idle, so the first request can be slow.

## Project structure

```
client/                 React app (Vite)
server/
  src/config/           db connection
  src/models/           User, Upload, BillingRecord
  src/routes/           auth, uploads, analytics
  src/controllers/
  src/middleware/       auth, validate
  src/services/         csvParser, series, anomaly, wasteRules
  scripts/seed.js       demo data
  tests/                unit + integration tests
docs/                   AI_LOG.md, sample CSVs, screenshots
```