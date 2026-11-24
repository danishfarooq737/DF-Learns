# DF Learn — Architecture

## Overview

DF Learn is a full-stack Learning Management System. The backend is a
layered Express + TypeScript REST API backed by MongoDB (Mongoose); the
frontend is a React + Vite + TypeScript single-page application. The two
sides communicate only through the versioned API (`/api/v1`) using one
canonical response format.

## Repository layout

```text
df-learn/
├── backend/            # Express + TypeScript API (see backend/README.md)
│   └── src/
│       ├── config/     # env validation (Zod, fail fast)
│       ├── modules/    # one folder per domain (health, auth, courses, …)
│       ├── middleware/ # requestId, notFound, errorHandler
│       ├── database/   # Mongoose connection management
│       ├── utils/      # logger, AppError, apiResponse, asyncHandler
│       └── tests/      # Vitest + Supertest
├── frontend/           # React + Vite + TypeScript SPA (see frontend/README.md)
│   └── src/
│       ├── app/        # router + root App component
│       ├── layouts/    # AppLayout (sidebar / header / drawer)
│       ├── pages/      # one page per route
│       ├── components/ # ui/ = shadcn-style primitives
│       ├── features/   # feature modules (populated from Sprint 3)
│       ├── services/   # typed API calls (one file per resource)
│       ├── hooks/      # shared hooks (useTheme, …)
│       ├── schemas/    # Zod form schemas (from Sprint 2)
│       ├── types/      # shared TypeScript types
│       ├── lib/        # api-client, query-client, utils
│       └── constants/  # navigation, enums
├── docs/               # architecture, API, database, security, testing, design system
├── docker-compose.yml  # dev stack: MongoDB + API + Vite
└── README.md
```

## Backend architecture

Layered, one domain per module:

- **Routes** — thin: HTTP method + path → controller only.
- **Controllers** — thin: parse/validate input, call a service, send the
  canonical response. No business logic, no database calls.
- **Services** — business logic and authorization checks.
- **Repositories** — Mongoose queries (one per model, from Sprint 3).
- **Models** — Mongoose schemas with validation and indexes (from Sprint 3).
- **Validators** — Zod schemas, run before any business logic.
- **Middleware** — request ID, auth (Sprint 2), rate limiting (Sprint 2),
  404, central error handler.
- **Utils** — logger, AppError, response helpers.

### Decisions (Sprint 1)

| Decision | Choice | Reason |
| -------- | ------ | ------ |
| Module system | CommonJS (`"module": "commonjs"`) | Simplest reliable `tsc` → `node dist/` path; no `.js` import-extension ceremony |
| Env validation | Zod schema, parsed at import, throws on failure | Fail fast: a misconfigured server must never boot silently |
| Logging | pino (JSON), request-scoped child loggers | Structured, searchable; auth headers/cookies redacted |
| Request IDs | `x-request-id` header, reused or generated (UUID) | End-to-end traceability; echoed in every response |
| Errors | `AppError` + central handler, canonical `{success, error}` shape | One error format everywhere; stacks never leak to clients |
| DB failure mode | Connect in background; readiness reports `not_ready` (503) | Liveness stays truthful, orchestrators get a real signal |
| Graceful shutdown | SIGTERM/SIGINT → close HTTP server, disconnect MongoDB | No dropped in-flight work on deploy/restart |
| Response format | `{success, data, message}` / `{success, error: {code, message, details?}}` | Matches the brief §11 contract exactly |

## Frontend architecture

- **Routing** — React Router (`createBrowserRouter`). Routes are only
  registered when their page exists, so there are no dead links.
- **Data** — TanStack Query for all server state; the API client is the
  only place `fetch` is called. No direct API calls inside UI components.
- **Forms** — React Hook Form + Zod (from Sprint 2, when the first forms
  land).
- **Design system** — Tailwind tokens + shadcn/ui primitives, documented
  in `docs/design-system.md`.
- **Motion** — Framer Motion, subtle page/drawer transitions, `MotionConfig
  reducedMotion="user"` so `prefers-reduced-motion` is respected.

## AI integration (planned, Sprint 6)

A provider-agnostic service layer (`backend/src/modules/ai/`) will wrap the
Gemini API: server-side key handling only, structured output validated
against Zod schemas, per-user rate limits and usage logging
(`AIUsage` model). No AI key ever reaches the frontend.

## File storage (planned)

A storage abstraction (S3-compatible / Cloudinary) behind one interface.
Local filesystem is never used for permanent production uploads.

## What Sprint 1 delivered

- Backend + frontend project setup, strict TypeScript, env validation,
  structured logging, request IDs, central error handling.
- MongoDB connection management + liveness/readiness health endpoints.
- Design-token system, shadcn/ui base components, app shell, routing,
  live health status on the dashboard, honest empty states.
- Tests: backend health + env validation; frontend layout + dashboard.
- Docs: this file, API, database, security, testing, design system.
- Dev Docker Compose (MongoDB + API + Vite).

## What Sprint 2 picks up

Authentication & RBAC: registration, login/logout, email verification,
password reset, JWT access + rotating refresh tokens (HttpOnly cookies),
CSRF protection, login rate limiting, role middleware, protected routes,
auth pages (sign in / sign up / forgot password), and the User model.
