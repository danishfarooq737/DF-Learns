# DF Learn — Security Audit (Sprint 9)

Date: 23 November 2026. Scope: the whole codebase as it stood after
Sprints 1–8, audited and fixed in Sprint 9. Every finding below was
verified by reading the code and, where a fix was made, by a test run
or a live check. Nothing here is a guess.

Severity scale: **Critical** (exploitable now, data or access loss),
**High** (exploitable with effort or a precondition), **Medium**
(defense-in-depth gap), **Low** (hygiene), **Info** (verified sound —
recorded so the next audit does not re-open it).

## Findings that were fixed in Sprint 9

### 1. Certificate download allowed path traversal — High (fixed)

- **Location:** `backend/src/modules/certificates/certificate.service.ts`
  (`readCertificatePdf`), routes
  `backend/src/modules/certificates/certificate.routes.ts`.
- **Finding:** the download endpoint built the PDF path from the
  `certificateId` route parameter without a traversal guard. A value
  such as `../../etc/passwd` could resolve outside the certificate
  storage directory.
- **Fix:** two layers. (a) A new `validateParams` middleware
  (`backend/src/middleware/validate.ts`, `types/express.d.ts` gains
  `validatedParams`) applies the Zod schema
  `certificateIdParamSchema` (`^DFL-[A-HJ-NP-Z2-9]{8}$`) to the
  verify, get and download routes — a `../` id is rejected with 400
  before any filesystem access. (b) `readCertificatePdf` now resolves
  the path and rejects anything that escapes the storage directory,
  so even a future caller that skips validation cannot escape.
- **Verification:** `backend/src/tests/certificates.test.ts` — malformed
  ids (`DFL-123`, `DFL-00000000`, `not-an-id`, `DFL-ABCDEFGH1`) return
  400 on all three id routes; storage-escape paths (`../outside.pdf`,
  `../../etc/passwd`) are rejected; valid save/read still works.
  31 tests in `certificates.test.ts` + `auth.test.ts` pass.

### 2. No rate limit on verify-email / reset-password — Medium (fixed)

- **Location:** `backend/src/modules/auth/auth.routes.ts`.
- **Finding:** login and register were rate-limited, but
  `POST /auth/verify-email` and `POST /auth/reset-password` were not.
  An attacker could brute-force 24-hour verification/reset tokens by
  volume — the tokens are random enough that guessing is impractical,
  but the endpoint was the only unauthenticated one without a limit.
- **Fix:** both endpoints now use the shared in-memory rate limiter,
  10 requests/hour per IP, with separate counters per endpoint
  (`keyPrefix: 'verify-email'` / `'reset-password'`).
- **Verification:** `backend/src/tests/auth.test.ts` — the rate-limit
  block runs last so the counts are deterministic (3 prior
  verify-email + 2 prior reset-password calls in the file, then
  verify-email returns 400×7 then 429×2; reset-password 400×8 then
  429×2).

### 3. Seed password was a fixed constant — Low (fixed)

- **Location:** `backend/src/scripts/seed.ts`.
- **Finding:** every dev seed used the password `SeedPass123` for all
  14 users. Harmless in development (the seed refuses production and
  the users are fictional), but a fixed password is a fixed password.
- **Fix:** the password is now overridable with the `SEED_PASSWORD`
  environment variable (default still `SeedPass123` for local dev).
  Documented in `backend/README.md` and `.env.example` is unchanged
  (no seed password belongs in it).

## Findings verified sound (no fix needed)

### 4. Authentication — Info (verified)

- JWT access tokens are 15 minutes, signed with `JWT_ACCESS_SECRET`
  (env schema requires ≥ 32 characters); refresh tokens rotate on
  every use, are stored hashed, and **reuse of a rotated token revokes
  the whole token family** (reuse detection, tested in
  `tokens.test.ts`). Password change and password reset revoke all
  refresh sessions. Suspended users are blocked at login and on every
  authenticated request — the role/status is read from the database on
  every request, never trusted from the token. CSRF double-submit is
  enforced on refresh and logout. Rate limits: login 5/15 min per
  email+IP, register 5/hour per IP, plus the two endpoints fixed above.
- **Login stays allowed before email verification** (Sprint 2 design
  decision, unchanged in Sprint 9); only suspended accounts are
  blocked.

### 5. Authorization / IDOR — Info (verified)

- Every route carries `authenticate` + `requireRole(...)` at the router
  level, and ownership is checked in the services, not only in the
  routes: quiz attempts, certificates, progress and enrollments all
  scope to the caller (owner, course owner, or admin). A stranger's
  attempt or certificate returns **404** (existence-hiding, the same
  pattern as the rest of the app), not 403 — verified live by the
  Playwright negative E2E tests (`frontend/e2e/negative.spec.ts`):
  wrong role → 403 on admin analytics, stranger attempt → 404,
  stranger certificate → 404, duplicate enroll → 409, attempt without
  enrollment → 403, invalid/missing token → 401.
- An instructor cannot touch another instructor's courses or quizzes:
  the service checks `course.instructorId === caller.id` (admin
  bypass) on every write.

### 6. Input validation — Info (verified, one addition)

- Every endpoint validates its body with Zod before business logic
  (`validateBody`); query strings are validated with `validateQuery`
  (e.g. trends `days` is bounded **1–90, default 30** in
  `analytics.validators.ts`); route params are now validated too
  (`validateParams`, added for certificates in this sprint — see
  finding 1). File/URL allowlists: lesson video URLs accept only
  YouTube/Vimeo hosts, thumbnail URLs must be `https` (Zod
  `.url()` + host check in the course validators). No raw HTML
  rendering: **zero** occurrences of `dangerouslySetInnerHTML` in
  `frontend/src` (grep, 23 Nov 2026); lesson text is rendered as
  paragraphs. No `eval`, no `__proto__` assignment anywhere in
  `backend/src`.

### 7. Secrets — Info (verified)

- Grep of `backend/src` + `frontend/src` for hardcoded API keys,
  tokens, passwords and cloud credentials returned **no real secrets**.
  The only password-like literals are test fixtures (`StrongPass1`
  etc. in `backend/src/tests/*.test.ts`) and the dev-only seed password
  (finding 3). `backend/.env.example` and `frontend/.env.example`
  contain placeholders only (`<redacted>` for JWT secrets, empty for
  the AI key). `.env` is gitignored; no real `.env` exists in the repo.

### 8. Headers / CORS / error handling — Info (verified)

- `helmet()` is applied to every response (`app.ts`); CORS allows
  exactly one origin, `FRONTEND_URL` from env — no wildcard, no
  reflected origin. Body size is capped at 1 MB. The central error
  handler returns the canonical `apiResponse` shape and never leaks
  stack traces or internal paths (verified in the Sprint 1–8 test
  suites: error responses contain only `code` + `message`).

## Dependency audit — BLOCKED on this VM

`npm audit` could **not** run on either package: the registry's audit
endpoint returns **403 `policy_denied`** from this VM (verified for
both `backend/` and `frontend/` on 23 Nov 2026). This is a network /
registry-policy block, not a clean bill of health. **No high/critical
audit findings were fixed or verified in this sprint, and none are
claimed.** Before release, run `npm audit` on a machine with registry
access, fix or document every high/critical finding (safe minor/patch
bumps only), and re-record the results here.

## What is left for a later sprint

- Run `npm audit` (blocked above) and record the outcome.
- Re-audit when a payment flow lands (Sprint 10 scope decision) — the
  paid-enrollment 400 is a deliberate stub, not a security boundary.
- Consider `validateParams` on the remaining id params
  (course/quiz/lesson ids are Mongo ObjectIds and are rejected by the
  repository layer with 404 today; the certificate case was the only
  one that reached the filesystem).
