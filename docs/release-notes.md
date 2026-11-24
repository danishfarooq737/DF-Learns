# DF Learn — Release Notes (Sprint 10, 23 November 2026)

DF Learn is an enterprise AI-powered Learning Management System:
instructors create courses and quizzes, students enroll, learn, take
quizzes and earn verifiable certificates, and admins run the platform
through real analytics. This is the first release — all 10 sprints
complete. Nothing is deployed and nothing has been pushed to GitHub;
deploy manually with `docs/deployment.md`.

## What shipped in each sprint

**Sprint 1 — Foundation.** Express + TypeScript (strict) backend with
layered modules, Zod env validation that fails fast, structured pino
logging with request IDs, canonical response shapes and a central
error handler that never leaks stacks; React + Vite + TypeScript
frontend with Tailwind + shadcn/ui design system, app shell, routing,
TanStack Query and a typed API client. Liveness + readiness health
endpoints; the database connects in the background and a down database
never crashes the process.

**Sprint 2 — Authentication & RBAC.** Register/login with bcrypt
(cost 12), JWT access tokens (15 min) + rotating refresh tokens with
family revocation on reuse, roles (student / instructor / admin),
rate limits on auth endpoints, CSRF double-submit on refresh/logout,
email verification and password reset (log email provider). Login is
deliberately **not** blocked before email verification — only
suspended accounts are blocked; the response carries
`emailVerified:false` and the profile page shows the state.

**Sprint 3 — Course Management.** Course CRUD with a server-side
status machine (draft → submitted → approved → published → draft /
archived), admin reject with a required reason, categories, sections
and lessons with drag-and-drop reorder (persisted), public catalog
with search / filters / sort / pagination, curriculum preview that
strips lesson content from strangers, and URL allowlists (YouTube /
Vimeo for video lessons, https thumbnails).

**Sprint 4 — Enrollment & Learning.** Free enrollment into published
courses (duplicate → 409, withdrawn enrollments reactivate the same
record), lesson-content gating (enrolled / owner / admin only),
per-lesson progress with real completion percentages, enrollment
flipping to completed server-side, and a lesson player with YouTube
resume. Paid courses return a clear 400 — there is no payment flow
yet, by design.

**Sprint 5 — Assessment Engine.** Quiz builder (multiple choice,
multiple select, true/false, short answer), timed attempts with
auto-submit, server-side scoring, and a hard guarantee: correct
answers are **never** sent to the client before submission. Review
mode shows per-question correctness and explanations; instructor
analytics show pass rate, average and per-question correct rates.

**Sprint 6 — AI Features.** Provider-agnostic AI layer (Gemini by
default, stub provider for tests only): AI quiz generation into draft
quizzes, lesson summaries (cached, refreshable; video lessons are
summarized from title + description only, stated honestly), and a
learning assistant grounded in the student's enrolled courses with
sources and a groundedness flag. Three-layer prompt-injection
defense, per-user rate limits, per-request usage rows. With no API
key every AI endpoint returns 503 `AI_NOT_CONFIGURED` — AI content
is never fabricated.

**Sprint 7 — Certificates & Notifications.** PDF certificates
(pdfkit + QR code) auto-issued on completion with unique `DFL-`
ids, a public verification page, and 8 in-app notification types
fired at the moment the event happens. Dev-only seed script
(`npm run seed`: 1 admin, 3 instructors, 10 students, 8 courses,
12 enrollments, 4 quizzes, 3 certificates).

**Sprint 8 — Analytics & Admin.** Admin dashboard with real MongoDB
aggregations (users by role, courses by status, enrollments by
status, certificates, quiz pass rate + average, AI usage by feature),
30-day trends (zero-filled), instructor analytics (per-course
completion + quiz averages, per-lesson completion, per-question
rates), user management (role change, suspend/reactivate — self-change
blocked, last-admin guard, suspend revokes refresh tokens), and an
append-only audit log of admin actions.

**Sprint 9 — Security & QA.** Security audit (`docs/security-audit.md`)
with three fixes: certificate path traversal (High), missing rate
limits on verify-email / reset-password (Medium), fixed seed password
now overridable (Low). Full backend suite fixed to run green in one
parallel run (unique replica-set dbPath per test file). Playwright
E2E harness (API-level green; browser test skipped — see below).
Accessibility audit with 3 contrast failures fixed
(`docs/accessibility.md`). Code-splitting: entry chunk 1,283 kB →
276 kB, no chunk warning. Production robustness: the backend now
retries the database connection instead of staying disconnected
after a failed boot.

**Sprint 10 — Release.** Production builds, this release's
deployment guide (`docs/deployment.md`: GitHub, MongoDB Atlas,
Render backend, Vercel frontend, post-deploy checklist), release
notes, and the ZIP package. No code changes to any feature; the
login-before-verification behaviour and the paid-enrollment 400 are
unchanged.

## Final verification (23 November 2026, all real runs)

- Backend: typecheck clean, build clean, full suite **239 tests,
  0 failures, one parallel run** (19 files).
- Frontend: typecheck clean, production build clean (entry
  276.00 kB, largest chunk charts-vendor 425.88 kB, no chunk-size
  warning), **49/49 tests** (9 files), build smoke check passes.
- Playwright E2E (`npm run test:e2e`): **7 passed, 1 skipped** —
  API-level flow + negative tests green; the browser test is skipped
  (see Known limitations).
- Live smoke check against a real local mongod: register → login →
  course → publish → enroll → complete lessons → certificate issued
  → public verification, all passed; paid enrollment returned the
  clear 400; login before verification returned `emailVerified:false`.
- Secrets sweep clean: no real `.env` in the repo, no hardcoded
  secrets in source, zero `dangerouslySetInnerHTML`, no
  `alert()` / `confirm()` / `prompt()` calls (only comments and a
  validation test fixture mention them).

## Known limitations (carried forward)

- **`npm audit` blocked on this VM.** The registry's audit endpoint
  returns 403 `policy_denied` for both packages. Run `npm audit` on
  a machine with registry access before the first production deploy
  and fix or document every high/critical finding. No audit result
  is claimed here.
- **Browser E2E skipped on this VM.** The Hatch Chromium build
  force-enables Local Network Access checks and blocks every
  navigation from `about:blank` to localhost
  (`ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`); the flags,
  permissions, CDP variants and VM-IP route were all verified not to
  unblock it, and downloading upstream Chromium needs an egress
  approval that timed out. `e2e/full-flow.spec.ts` is skipped with
  the full evidence in its header; the same journey runs green at
  API level and the UI is covered by the jsdom suite. Un-skip it on
  a machine with a normal Chromium build.
- **Frontend against a live backend in a real browser: not tested.**
  (Same root cause as above.)
- **No real email is sent.** Verification and password-reset links
  go to the server log (log provider). Wire a real provider
  (SendGrid / SES / Mailgun) into `services/email.service.ts`
  before relying on email delivery.
- **No payment flow.** Paid courses return a clear 400 on enroll.
- **Certificate PDFs live on local disk** (`CERTIFICATE_STORAGE_PATH`,
  default `./data/certificates`). On Render's free tier the disk is
  ephemeral — a redeploy can delete issued PDFs (the certificate
  records in MongoDB survive). Move storage to S3/Cloudinary via the
  existing abstraction before promising permanent downloads.
- **Rate limits are in-memory** (per instance). Move to Redis if the
  backend ever scales past one instance.
- **Free-tier sleep:** Render's free service sleeps after inactivity
  and Atlas M0 auto-pauses; both recover automatically (see
  `docs/deployment.md` §2 and §6).

## ZIP package

`DF-Learn.zip` (in `~/workspace/your_files/`, about 536 KB, 323
files) contains the full project — `backend/`, `frontend/`,
`docs/`, `docker-compose.yml`, `.gitignore`, `README.md` — and
excludes `node_modules`, `dist`, `build`, `.git`, any real `.env`,
seed PDFs/certificates, coverage and Playwright artifacts. Verified
with `unzip -t` (no errors) and a content listing (no excluded
paths, no secrets — the only password-like literal is the documented
dev-only seed password `SeedPass123`, which the seed refuses to use
in production).

## Full system testing — 23 November 2026

Run after the final integration test (121/121 API + 5/5
frontend-over-HTTP), on the release build: local mongod 8.2.6
(replica set `rs0`, port 27101), built backend on :5100, built
frontend. Real runs, real numbers, no mocks. Main script
`~/workspace/.tmp/df-learn-systest/systest.cjs`: **85/91 checks
passed** (clean run 6; each finding below reproduced 4–5 times).
Failure-paths script (`failpaths.cjs`): **15/15 passed**.

### Findings (5 — all reproduced, none fixed in this pass)

1. **Concurrent duplicate lesson-complete returns 500.**
   Two simultaneous `complete` calls on the same lesson for the
   same student: one 200, one 500 `INTERNAL_ERROR`. The loser
   should be a clean 4xx. End state is correct (exactly one
   certificate). Sequential behaviour is fine.
2. **Concurrent duplicate quiz submit returns 500.** Same
   pattern: one 200, one 500 `INTERNAL_ERROR` for the losing
   submit. A sequential re-submit of a closed attempt is a clean
   409 `CONFLICT`. End state is correct (one submission, correct
   score 2/2). Likely an optimistic-concurrency/version conflict
   surfacing as an unhandled 500 in both cases.
3. **Deleting a question mid-attempt removes it from the live
   attempt.** The stored `questionOrder` snapshot still holds all
   3 ids, so the snapshot protects against reorder/option edits —
   but presentation and scoring filter out questions missing from
   the DB, so a deleted question vanishes from a live attempt
   (3 → 2 presented) and is skipped from scoring (2/2). Adding a
   question mid-attempt does not affect the live attempt.
4. **Course delete is permanently blocked once anyone has ever
   enrolled.** The delete guard counts *all* enrollment records,
   including withdrawn ones, so after the only enrollment is
   withdrawn the delete still returns 409 ("Archive it
   instead"). The cascade itself is clean on never-enrolled
   courses (DB check: sections/lessons/quizzes/questions/attempts
   all 0 after delete). Consequence: the progress-row cascade is
   unreachable through the API.
5. **Malformed JSON body returns 500.** `express.json()` throws a
   `SyntaxError` that the error handler does not map, so an
   invalid JSON body gets 500 `INTERNAL_ERROR` instead of 400.
   The error shape is still canonical (no stack trace, no paths).

### What held

- **Concurrency (rest):** two students enrolling simultaneously
  both succeed (201/201, roster total 2); same-student double
  enroll race → one 201 + one 409, exactly 1 record in the DB;
  two students completing the last lesson simultaneously → both
  200, exactly one certificate each.
- **Failure paths:** backend booted with no database reports
  readiness 503 and stays alive; once mongod appears, readiness
  flips 503 → 200 in ~8 s without a restart and the write path
  works. Mongod killed mid-flow: in-flight requests finished
  (200s, max 126 ms) or errored cleanly; readiness 503 while down;
  a catalog request while down returns 500 after ~5 s (driver
  server-selection timeout, canonical shape); after mongod
  restarts, readiness flips back in ~10 s without restarting the
  backend, data intact (205 courses before and after), login and
  enrollments work.
- **Auth/rate limits (exact thresholds observed):** login 5
  attempts / 15 min per IP+email (6th → 429,
  `retryAfterSeconds: 900`); register 10 / hour per IP (11th →
  429). Expired refresh token → 401, clean re-login works.
  Refresh rotation issues a new token; replaying the old token
  revokes the whole family (rotated token also 401 after replay).
  Refresh with no cookie → 403 (CSRF gate, by design).
- **Data integrity:** duplicate enroll 409; one in-progress
  attempt per student per quiz (second start 409, allowed again
  after abandon); un-completing a lesson flips the enrollment
  back to active with no duplicate certificate on re-completion;
  deleting a lesson/section removes its orphaned progress rows
  (DB-verified); category delete 409 while courses use it.
- **Performance** (dataset: seed + 30 generated courses, 100
  generated enrollments, 3 runs each): catalog list 11/6/6 ms,
  page 2 limit 50: 14/9/26 ms, admin overview 47/7/5 ms,
  trends-90d 6/5/25 ms, instructor overview 19/15/18 ms, course
  detail 6/5/6 ms, my-enrollments 45/50/46 ms. Pagination:
  `limit` above 50 is rejected with 400 (not silently clamped),
  `limit=0` → 400, page beyond the last → 200 with an empty list.
  No endpoint returned unbounded data.
- **Error handling (rest):** unknown route 404, wrong method on a
  known route 404, wrong-typed fields 400 naming the field,
  certificate `../` ids 400, NoSQL/SQL/`$where`-shaped search
  strings treated as plain text (200, no crash). Every error
  response checked had the canonical shape with no stack trace
  and no internal paths.
- **Production path:** every `process.env` use in the backend
  exists in `backend/.env.example` (the `SEED_PASSWORD` doc gap
  noted here was closed in the system-testing fixes below) and
  the test-only `MONGOMS_SYSTEM_BINARY`/`HOME`. `.gitignore` covers `.env`,
  `node_modules`, `dist`, `build`, `data/`, `coverage`,
  `playwright-report/`, `test-results/` (pattern inspection —
  no git repo exists locally, so `git check-ignore` could not
  run). `docker-compose.yml` is valid YAML with services
  `mongo`/`backend`/`frontend`. ZIP re-verified: `unzip -t`
  clean, 323 files, 548,695 bytes, no forbidden entries.
- **Accessibility (static code check only — no browser):** every
  form input has a label (the two raw checkboxes are wrapped in
  `<label>`); the confirm dialog has `role="alertdialog"`,
  `aria-modal`, labelledby/describedby, focus-to-Cancel and
  Escape-to-cancel; all 9 icon-only buttons carry descriptive
  `aria-label`s; a global `:focus-visible` ring plus
  component-level rings; reduced motion wired both in CSS
  (`prefers-reduced-motion`) and in framer-motion
  (`MotionConfig reducedMotion="user"`). The notification-bell
  Escape-to-close gap was **fixed** in the system-testing fixes
  below.

### Regression baseline (same day)

- Backend suite: **239/239 passed, 19 files**, exit 0
  (~309 s, one parallel run).
- Frontend suite: **49/49 passed, 9 files**, exit 0.
- Playwright E2E: **7 passed + 1 skipped** (the browser test;
  Hatch Chromium blocks localhost navigation), exit 0.
- Frontend build: exit 0 (entry 276.00 kB, largest chunk
  425.88 kB). Backend build: exit 0 (`tsc` clean). Build smoke
  check: passed.

### Still unverified (needs a different environment)

Real-browser rendering, `docker compose up` (no Docker daemon on
the test VM), `npm audit` (registry 403 on this VM), real email
delivery, real Gemini calls, the payment flow, and load testing
beyond the timings above.

## System-testing fixes — 23 November 2026

Fixes for the 3 mechanical findings from full system testing
above, plus the known notification-bell gap and the `.env.example`
doc gap. Verified against the same setup (local mongod 8.2.6,
replica set `rs0`, :27101; built backend on :5100): the full
system-test script was re-run after the fixes — **89/91 checks
passed** (was 85/91). The 2 remaining failures are the open
design questions (findings 3 and 4), intentionally unchanged.

1. **Concurrent duplicate lesson-complete → 200/200 (was
   200/500).** `backend/src/modules/enrollments/enrollment.service.ts`:
   progress-row creation now handles the duplicate-key race
   (`findOrCreateProgress` — a 11000 means a concurrent request
   created the row first, so the existing row is used), progress
   saves retry once after a version conflict
   (`applyAndSaveProgress`), and the enrollment status flip
   reloads and re-derives after a version conflict
   (`refreshEnrollmentCompletion`). Verified: the double-complete
   race returns 200/200 and still yields exactly 1 certificate.
   Root cause confirmed pre-fix from the backend log: E11000
   duplicate key on `lessonprogresses` index
   `enrollment_1_lesson_1`.
2. **Concurrent duplicate quiz submit → 200/409 (was
   200/500).** `backend/src/modules/quizzes/quiz.service.ts`:
   `submitAttempt` maps a Mongoose `VersionError` from the
   closing save to the same 409 `CONFLICT` ("This attempt is
   already closed") the sequential re-submit already returned.
   Verified: race loser 409 `CONFLICT` with the canonical error
   shape; the attempt is submitted once with the correct score
   (2/2). Root cause confirmed pre-fix from the backend log: a
   `VersionError` (`version: 0`, `modifiedPaths` set) from
   `saveAttempt`.
3. **Malformed JSON body → 400 (was 500).**
   `backend/src/middleware/errorHandler.ts`: body-parser
   `SyntaxError` (`type: 'entity.parse.failed'`, `status: 400`)
   is now mapped to 400 `VALIDATION_ERROR` ("The request body is
   not valid JSON") with the canonical shape and no leak.
   Verified: `POST /auth/login` with `{invalid json` returns
   400; valid requests are unaffected. The post-fix backend log
   shows zero "Unhandled error" entries for the whole system-test
   run.
4. **Notification bell closes on Escape (was open since Sprint
   9).** `frontend/src/components/notifications/NotificationBell.tsx`:
   a `keydown` listener closes the panel on Escape while it is
   open (listener removed on close/unmount). Verified: new test
   "closes the panel when Escape is pressed" in
   `frontend/src/tests/notifications.test.tsx`; frontend suite
   now **50/50 passed** (was 49/49). `docs/accessibility.md`
   updated to record the fix.
5. **Doc fix:** `SEED_PASSWORD` added to
   `backend/.env.example` with a dev-only comment (default
   `SeedPass123`, seed refuses to run in production).
6. **Concurrent double-abandon — investigated, no fix needed
   (same day).** The fix round had flagged `abandonAttempt`
   (`backend/src/modules/quizzes/quiz.service.ts`) as having the
   same `VersionError` race as the duplicate-submit path. A live
   probe (real mongod 8.2.6, built backend on :5100) shows it
   does not: five consecutive double-abandon races all returned
   **200/200** with the attempt abandoned exactly once and zero
   errors in the backend log — never a 500. Root cause, confirmed
   against the installed Mongoose 8.24.10 source and a direct
   document-level probe: Mongoose only arms the version check
   (`$__.version`) when an **array** path is modified, and
   `abandonAttempt` changes only the scalar `status`, so its
   `save()` filter is just `{ _id }` and always matches (the
   probe's scalar-only double-save left `__v` at 0, while the
   submit path's whole-array `answers` assignment arms
   `VERSION_ALL`, which is why only the submit race threw).
   The 200/200 outcome is also consistent with the idempotent
   lesson-complete race fixed above. No code was changed; the
   ZIP was rebuilt only to include this note (same 323 files;
   the archived `quiz.service.ts` is byte-identical to the
   working file). Sequential behaviour is unchanged: a
   second abandon of an already-closed attempt returns 409
   `CONFLICT` ("This attempt is already closed").

### Regression baseline after the fixes (same day)

- System-test script: **89/91** (only findings 3 and 4 fail —
  the two open design questions, unchanged by design).
- Backend suite: **239/239 passed, 19 files**, exit 0 (~334 s,
  one parallel run).
- Frontend suite: **50/50 passed, 9 files**, exit 0 (49 + the
  new Escape test).
- Playwright E2E: **7 passed + 1 skipped** (the browser test;
  Hatch Chromium blocks localhost navigation), exit 0.
- Frontend build: exit 0 (entry 276.17 kB, largest chunk
  425.88 kB). Backend build: exit 0 (`tsc` clean).
- ZIP rebuilt from the same file set (323 files) and re-verified
  (`unzip -t` clean, no forbidden entries, fixed code confirmed
  inside the archive).

### Open design questions (for the user — not fixed here)

- **Finding 3:** should deleting a question mid-attempt affect
  the live attempt? The stored snapshot still holds all 3
  question ids, but presentation and scoring filter out questions
  missing from the DB (live attempt shows 3 → 2, deleted
  question skipped from scoring).
- **Finding 4:** should a withdrawn enrollment still block
  course deletion? The delete guard counts all enrollment
  records including withdrawn ones, so a course can never be
  deleted once anyone has ever enrolled (409 "Archive it
  instead").
