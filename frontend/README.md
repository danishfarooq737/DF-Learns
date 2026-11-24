# DF Learn — Frontend

React + Vite + TypeScript (strict) frontend for the DF Learn Learning
Management System. Tailwind CSS + shadcn/ui components, Framer Motion,
React Router, TanStack Query, React Hook Form, Zod, Recharts, Lucide icons.

## Status — RELEASE (Sprint 10, 23 November 2026)

Implemented: all 10 sprints — auth pages, course catalog, enrollment,
lesson player, quizzes, certificates, admin dashboards, charts,
forms, notifications and AI features. Routes are only registered when
their page exists — there are no dead links. See
`docs/release-notes.md` for what shipped in each sprint. Nothing is
deployed and nothing has been pushed to GitHub; deploy manually with
`docs/deployment.md`.

## Setup

```bash
npm install
cp .env.example .env   # optional locally; the dev proxy covers /api
```

## Run

```bash
npm run dev        # Vite dev server on http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run preview    # serve the production build locally (port 5174)
npm test           # Vitest + Testing Library suite
npm run test:e2e   # Playwright E2E: real backend + real mongod + real built frontend
npm run typecheck
```

## Design system

Tokens live in `src/index.css` (shadcn CSS variables, light + dark) and
`tailwind.config.ts` (brand indigo palette, Manrope display font, Inter
body font). See `docs/design-system.md` for the full token reference.

## End-to-end tests (Sprint 9)

`npm run test:e2e` builds the frontend and backend, then runs the
Playwright suite in `e2e/` against the REAL built backend (port 5001),
a REAL local mongod (single-node replica set, port 27018, data under
`~/workspace/.tmp/e2e-mongo`), and the REAL built frontend served by
`vite preview` (port 5174 — 5173 is taken by another project's
dashboard in this VM). Nothing in the app is mocked. `e2e/api-flow.spec.ts`
runs the 14-step journey (register → course → enroll → learn → quiz →
certificate → public verify → admin approve → instructor analytics →
notifications) over real HTTP; `e2e/negative.spec.ts` covers the
authorization boundaries (403 / 404 / 409 / 401).

**Browser tests are skipped on this VM (23 Nov 2026):** the Hatch
Chromium build force-enables Local Network Access checks and blocks
every navigation from `about:blank` to localhost with
`ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS` — verified that
`--disable-features=LocalNetworkAccessChecks`, granting the
`local-network-access` permission, CDP `transitionType` variants, and
the VM-IP route do not unblock it, and downloading upstream Chromium
needs an egress approval. `e2e/full-flow.spec.ts` (the same journey in
a real browser) is skipped with the full evidence in its header; the
UI itself is covered by the jsdom suite (`npm test`). Un-skip it the
day a non-Hatch browser is available. Chromium is the installed binary
at `/opt/meta-chromium/chrome` (it needs the WebGL domain policy
switches in `playwright.config.ts` to start at all). `npm run preview`
serves on 5174 for the same reason.

## Notes

- No fake data anywhere: pages with no backend data yet render explicit
  empty states instead of invented numbers.
- The dashboard "Platform status" card calls the real backend
  `GET /api/v1/health` endpoint and shows loading / error / live states.
