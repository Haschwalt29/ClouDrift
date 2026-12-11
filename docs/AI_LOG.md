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