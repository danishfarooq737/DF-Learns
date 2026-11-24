# DF Learn — Testing

## Sprint 1 test suites

### Backend — Vitest + Supertest (`backend/src/tests/`)

| File | Covers |
| ---- | ------ |
| `health.test.ts` | `GET /api/v1/health` returns 200 + canonical shape; request-ID header echo; `GET /api/v1/health/ready` returns 503 `SERVICE_UNAVAILABLE` while MongoDB is disconnected; unknown routes return 404 `NOT_FOUND` |
| `env.test.ts` | `parseEnv` accepts valid config and applies defaults; throws on missing `MONGODB_URI`, short JWT secret, invalid `FRONTEND_URL` |

Run: `cd backend && npm test` (or `npm run test:watch`).

### Frontend — Vitest + Testing Library (`frontend/src/tests/`)

| File | Covers |
| ---- | ------ |
| `app.test.tsx` | App shell renders brand + all five navigation links with correct hrefs; theme toggle present; dashboard shows live platform status from the mocked health service; dashboard renders honest empty states (no fake data) |

Run: `cd frontend && npm test`.

## Rules

- Never invent test results: a test counts as passing only when it was
  executed and reported green. Anything not run is listed as unverified.
- Tests use the same canonical response shapes as production code, so a
  contract change breaks a test instead of silently drifting.
- Backend tests set dummy env values in `src/tests/setup.ts` (never real
  secrets); frontend tests mock the service layer, never the network.

## Planned

- Sprint 2: auth flow tests (register/login/refresh, role guards, rate
  limiting), protected-route tests.
- Sprint 3–7: per-module unit + integration tests (courses, enrollment,
  progress, quiz scoring, certificates, AI validation).
- Sprint 9: Playwright end-to-end suite covering the full journey
  (register → create course → approve → publish → enroll → learn → quiz
  → certificate → verify), plus negative tests for unauthorized access.
