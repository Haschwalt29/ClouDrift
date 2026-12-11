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

## Entry 2: CSV billing upload endpoint

**Phase:** 3, CSV upload (branch `feat/csv-upload`)
**Tool setup:** Code0 in VS Code, provider: [Copilot / OpenRouter, whichever was selected]

**Task:** Add `POST /api/uploads`: authenticated CSV upload, a pure parsing/validation service, bulk insert of valid rows as BillingRecords, and per-row error reporting.

**Prompt (short version):** Specified the expected columns, zod row validation (valid date, non-empty service, cost >= 0), required headers, per-row errors with line numbers, multer memory storage with a 5 MB limit and CSV-only filter, standard error shape, and a parser kept separate from the controller so it can be unit tested.

**What Code0 produced:** `services/csvParser.js`, `controllers/upload.controller.js`, `routes/upload.routes.js`, and the route mount in `app.js`. It reported only static review and ran nothing.

**What I verified (curl against the running server):**
- Good file: 201, 3 rows inserted.
- File with a negative cost, a blank service and an invalid date: 201, 1 row inserted, 3 rejected, with errors on lines 2, 3 and 4.
- Missing required column: 400 "Missing required column(s): cost".
- No token: 401. No file: 400. Non-CSV file: 400.
- Records stored in Atlas with the user and upload references. [confirm after checking]

**What I changed or rejected:**
- **Bug found by testing:** valid CSV files were rejected with "Only CSV files are allowed". The multer file filter required a CSV MIME type, but curl (and browsers on Windows with Excel) send `application/octet-stream` or `application/vnd.ms-excel`. Confirmed by forcing `type=text/csv`, which returned 201. Fixed by accepting those MIME types while still requiring a `.csv` extension.
- **Message quality:** an unparseable date produced "expected date, received Date". [Replaced with a clear "Invalid date (expected YYYY-MM-DD)" message. / Note: still to fix.]

**Outcome:** Upload works end to end and was merged to `main` via pull request.