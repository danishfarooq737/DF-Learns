# DF Learn — AI-Powered Learning Management System

A modern, production-oriented LMS for educational institutions,
independent instructors, students and administrators. Instructors
create courses, build quizzes and track progress; students enroll,
learn, take quizzes and earn verifiable certificates; admins see the
whole platform through real analytics.

## Status — RELEASE (Sprint 10, 23 November 2026)

All 10 sprints are complete and verified:

| Sprint | What shipped |
| --- | --- |
| 1 Foundation | Express + TypeScript backend, React + Vite frontend, design system, health endpoints |
| 2 Auth & RBAC | JWT + rotating refresh tokens, roles (student / instructor / admin), rate limits, CSRF |
| 3 Course Management | Approval workflow, categories, curriculum builder with drag-and-drop reorder, public catalog |
| 4 Enrollment & Learning | Free enrollment, progress tracking, lesson player with YouTube resume |
| 5 Assessment Engine | Quiz builder, timed attempts, server-side scoring (answers never sent before submission) |
| 6 AI Features | Gemini quiz generator, lesson summaries, learning assistant, injection defenses, rate limits |
| 7 Certificates & Notifications | PDF certificates with QR + public verification, 8 in-app notification types, seed data |
| 8 Analytics & Admin | Admin dashboard with real aggregates + trends, instructor analytics, user management, audit log |
| 9 Security & QA | Security audit + fixes, full test suite green, Playwright E2E, accessibility fixes, code-splitting |
| 10 Release | Production builds, deployment guide, release notes, ZIP package |

Verification (23 Nov 2026, all real runs on the build VM): backend
**239 tests, 0 failures, one parallel run**; frontend **49/49
tests**; Playwright API-level E2E **7 passed, 1 browser test
skipped** (Hatch Chromium blocks localhost navigation — see
`docs/release-notes.md`); production builds clean, entry chunk
276 kB, no chunk-size warning.

Nothing is deployed and nothing has been pushed to GitHub. Deploy
manually with `docs/deployment.md`.

## Tech stack

- **Backend:** Node 20+ · Express · TypeScript (strict) · Mongoose /
  MongoDB · Zod · JWT (httpOnly refresh cookies) · pdfkit + qrcode ·
  Vitest + Supertest
- **Frontend:** React 19 · Vite 6 · TypeScript (strict) · Tailwind +
  shadcn/ui · Framer Motion · React Router · TanStack Query · React
  Hook Form + Zod · Recharts · Vitest + Testing Library · Playwright
- **AI:** provider-agnostic abstraction; Gemini by default
  (`GEMINI_API_KEY`), stub provider for tests only

## Quick start

Requirements: Node.js 20+, npm, MongoDB (local or Atlas).

```bash
# Backend (http://localhost:5000)
cd backend
npm install
cp .env.example .env   # fill in real values — never commit .env
npm run dev

# Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

Or the whole dev stack with Docker (MongoDB included):

```bash
# Export JWT secrets first (generate with:
# node -e "console.log(require('crypto').randomBytes(48).toString('base64'))")
export JWT_ACCESS_SECRET=... JWT_REFRESH_SECRET=...
docker compose up
```

## Verify

```bash
cd backend && npm test && npm run build
curl -s http://localhost:5000/api/v1/health

cd frontend && npm test && npm run build && npm run smoke
npm run test:e2e   # Playwright: real backend + real mongod + real built frontend
```

## Seed data (development only)

```bash
cd backend && npm run seed   # 1 admin, 3 instructors, 10 students,
                             # 8 courses, enrollments, quizzes, certificates
```

The seed refuses `NODE_ENV=production` and never runs on server
start. The dev password for every seeded user is `SeedPass123`
(overridable with `SEED_PASSWORD`).

## Project structure

```text
df-learn/
├── backend/     # Express + TypeScript API
├── frontend/    # React + Vite + TypeScript SPA
├── docs/        # architecture, API, database, security, testing,
│                # design system, accessibility, deployment, release notes
├── docker-compose.yml   # dev stack only (MongoDB + API + Vite)
├── .gitignore   # includes node_modules and .env
└── README.md
```

See `docs/architecture.md` for decisions and the sprint plan,
`docs/api-documentation.md` for the endpoint reference, and
`docs/deployment.md` for the manual deployment steps (GitHub, Atlas,
Render backend, Vercel frontend).
