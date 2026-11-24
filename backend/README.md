# DF Learn — Backend API

Express + TypeScript (strict) REST API for the DF Learn Learning Management System.

## Status — RELEASE (Sprint 10, 23 November 2026)

Implemented: all 10 sprints — auth/RBAC, courses + curriculum,
enrollment + learning, quizzes, AI features, certificates +
notifications, analytics + admin, security audit + E2E, and release
packaging. See `docs/api-documentation.md` and
`docs/database-design.md` for the full endpoint and model reference,
and `docs/release-notes.md` for what shipped in each sprint.
Nothing is deployed and nothing has been pushed to GitHub; deploy
manually with `docs/deployment.md`.

## Seed data (development only)

```bash
npm run seed   # populates a dev database: 1 admin, 3 instructors, 10 students,
               # 8 courses, enrollments, progress, quiz attempts, certificates
```

The seed uses the real service/repository layer where practical, so
seeded data matches app-created data. Dev-only password for every
seeded user: `SeedPass123` (documented in the script output). The
script refuses to run when `NODE_ENV=production` and never runs on
server start. Re-run to reset: it wipes only the collections it seeds
(users, categories, courses, sections, lessons, enrollments, progress,
quizzes, questions, attempts, certificates, notifications, lesson
summaries, AI usage). Point `MONGODB_URI` at a dev database before
running it — never at production.

## Testing

```bash
npm test       # Vitest test suite (in-memory MongoDB)
```

Tests run against mongodb-memory-server using the locally cached mongod
8.2.6 binary (`~/workspace/.cache/mongodb-binaries/`, fetched with curl
in Sprint 2 because the egress proxy drops the auto-download). Set
`MONGOMS_SYSTEM_BINARY` to override the binary path. Course tests use a
single-node replica set (transactions power the delete cascade) with its
data directory under `~/workspace/.tmp/mongo-test-data/` — `/tmp` is a
512MB tmpfs and a wiredTiger replica set needs more than its free space.

Sprint 9 fixed the parallel-suite flakiness: each replica-set test
server now gets a unique dbPath (pid + timestamp + random) instead of
sharing one fixed path (`src/tests/testMongo.ts`). The full suite now
runs green in one parallel go: **19 files, 239 tests, 0 failures**
(23 Nov 2026, ~350s on this VM). If it flakes on a slower machine,
`npx vitest run --no-file-parallelism` is the reliable fallback — but
do not claim a parallel green run you did not see.

The seed password is overridable with `SEED_PASSWORD` (default
`SeedPass123`, dev-only; the seed refuses production).

## Startup / resilience

The server starts listening before the database is up and retries the
MongoDB connection in the background until it succeeds (`connectDatabaseWithRetry`
in `src/database/connection.ts`, Sprint 9). A failed first connection no
longer leaves the server permanently disconnected — readiness flips to
`ready` as soon as the database appears. Liveness (`/api/v1/health`) is
always 200 while the process runs; readiness (`/api/v1/health/ready`)
is 200 only while MongoDB is connected.

## Performance (seed dataset, live check 23 Nov 2026)

Seed data: 14 users, 8 courses, 12 enrollments, 3 certificates. Timings
are `curl` totals, 3 runs each, local mongod on this VM:

| Endpoint | Run 1 | Run 2 | Run 3 |
| --- | --- | --- | --- |
| `GET /api/v1/admin/analytics/overview` | 19 ms | 14 ms | 10 ms |
| `GET /api/v1/admin/analytics/trends?days=30` | 21 ms | 7 ms | 8 ms |
| `GET /api/v1/admin/analytics/trends?days=90` | 7 ms | 21 ms | 8 ms |
| `GET /api/v1/courses?limit=20` | 17 ms | 9 ms | 10 ms |
| `GET /api/v1/courses/:id` | 11 ms | 9 ms | 8 ms |
| `GET /api/v1/health` | 1 ms | 1 ms | 1 ms |

## Setup

```bash
npm install
cp .env.example .env   # fill in real values; never commit .env
```

## Run

```bash
npm run dev    # development (tsx watch)
npm run build  # TypeScript compile to dist/
npm start      # run the compiled build
npm run seed   # dev-only seed data (refuses NODE_ENV=production)
npm test       # Vitest test suite
npm run typecheck
```

## Endpoints (Sprint 1)

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | /api/v1/health | Liveness probe — 200 while the process runs |
| GET | /api/v1/health/ready | Readiness probe — 200 only when MongoDB is connected, otherwise 503 |

## Response format

Success:

```json
{ "success": true, "data": {}, "message": "Operation completed successfully" }
```

Error:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "The request could not be processed" } }
```

## Environment

All variables are validated at startup with Zod; the server refuses to boot
on invalid or missing critical config. See `.env.example` for the full list.
JWT secrets must be at least 32 characters.

## Notes

- The database connection is attempted in the background at startup. If
  MongoDB is unreachable, the server keeps serving health checks and
  readiness reports `not_ready` (503) — it does not crash.
- Logs are structured JSON (pino). Authorization headers and cookies are
  redacted automatically.
