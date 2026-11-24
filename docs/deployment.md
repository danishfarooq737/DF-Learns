# DF Learn — Deployment Guide (Sprint 10)

Manual deployment only. Nothing in this guide deploys anything by
itself — every step is run by a human in a dashboard or a terminal.
The project has never been deployed or pushed to GitHub; this guide
is the first deployment path.

## 0. What you deploy

| Piece | Where | What it is |
| --- | --- | --- |
| Backend API | Render (Web Service) | Express + TypeScript, `backend/` |
| Frontend SPA | Vercel | React + Vite, `frontend/` |
| Database | MongoDB Atlas (M0 free) | Cluster `df-learn` |
| Certificates | S3 / R2 when configured, else Render local disk (ephemeral) | PDF files in `certificates/<id>.pdf` on S3, or under `CERTIFICATE_STORAGE_PATH` locally — see §6 |

The backend serves the API at `/api/v1`; the frontend is a static
SPA that calls it through `VITE_API_URL`. There is no server-side
rendering and no Docker image in production — Render runs the
compiled Node build directly, Vercel serves the Vite build.

## 1. Push to GitHub

```bash
cd df-learn
git init
git add .
git status   # CHECK THIS before committing — see the list below
git commit -m "DF Learn — release (Sprints 1-10)"
git branch -M main
git remote add origin https://github.com/<your-username>/df-learn.git
git push -u origin main
```

**Must be committed:** `backend/src`, `frontend/src`, `docs/`,
`docker-compose.yml` (dev only), `.gitignore`, `README.md`,
`backend/package.json`, `frontend/package.json`,
`backend/.env.example`, `frontend/.env.example`.

**Must NEVER be committed** (already in `.gitignore` — verify with
`git status` before the first commit):

- `.env`, `.env.local`, `.env.*.local` — real secrets live here.
- `node_modules/`, `dist/`, `build/`, `*.tsbuildinfo`.
- `data/` — runtime-generated certificate PDFs.
- `coverage/`, `playwright-report/`, `test-results/`.
- `*.pem`, `*.key`, `*.crt`.

If `git status` shows any of those, stop and fix `.gitignore`
before committing. A real `.env` must never enter git history; if
one ever does, rotate every secret in it immediately.

## 2. MongoDB Atlas (M0 free)

1. Create a free account at https://cloud.mongodb.com and create a
   cluster (M0 Sandbox, any region close to your users; the free tier
   has no region choice that matters for this app).
2. **Database Access → Add Database User:** username + a strong
   password (save it — you need it in the connection string), role
   **Read and write to any database** (or `readWrite` on `df-learn`).
3. **Network Access → Add IP Address → Allow Access from Anywhere
   (`0.0.0.0/0`).** Render and Vercel use dynamic IPs, so a fixed
   allowlist does not work. This is the standard setup for this stack;
   the database user password is the protection.
4. **Database → Connect → Drivers:** copy the connection string. It
   looks like:
   `mongodb+srv://<db-user>:<db-password>@<cluster>.mongodb.net/df-learn?retryWrites=true&w=majority`
   Replace `<db-user>` and `<db-password>` with the user from step 2.
   The database name is `df-learn` (the part after `.net/`).
5. **M0 pause behaviour:** a free M0 cluster auto-pauses after a
   period of inactivity (Atlas shows it as paused). The app does not
   crash — the backend retries the connection in the background
   (Sprint 9) and readiness flips to `ready` once the cluster is
   back. To wake it, open the Atlas dashboard, select the cluster and
   click **Resume**. No data is lost by a pause.

## 3. Render — backend

1. https://dashboard.render.com → **New → Web Service** → connect the
   GitHub repo.
2. Settings:
   - **Root Directory:** `backend`
   - **Runtime:** Node (Render detects Node 20+ from `engines`).
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start` (runs `node dist/server.js`)
   - **Instance Type:** Free (sleeps after inactivity; first request
     after sleep takes ~30–60 s — the frontend handles this with its
     loading states, and the backend retries the DB connection).
3. **Environment variables** (Render → Environment). Every variable
   below is validated at startup by `backend/src/config/env.ts` —
   the server refuses to boot on a missing or invalid required value,
   so a bad value shows up immediately in the deploy log as
   `Invalid environment configuration: ...`.

   | Variable | Value | Notes |
   | --- | --- | --- |
   | `NODE_ENV` | `production` | Required. Seed script refuses to run in production. |
   | `PORT` | (leave unset) | Render injects `PORT` itself; the app defaults to 5000 locally. |
   | `MONGODB_URI` | Atlas string from §2 step 4 | Required. |
   | `FRONTEND_URL` | `https://<your-vercel-app>.vercel.app` | Required. This is the CORS origin — exactly one origin, no wildcard. Set it to the real Vercel URL (deploy the frontend first, or update this after, then redeploy the backend). |
   | `JWT_ACCESS_SECRET` | 64-char random string | Required, ≥ 32 chars. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
   | `JWT_REFRESH_SECRET` | a *different* 64-char random string | Required, ≥ 32 chars. Never reuse the access secret. |
   | `GEMINI_API_KEY` | (optional) | Only if AI features are wanted. Without it every AI endpoint returns `503 AI_NOT_CONFIGURED` — the app never fabricates AI content. |
   | `AI_PROVIDER` | `gemini` | Default; leave as is. |
   | `AI_MODEL` | `gemini-3.5-flash-lite` | Default; leave as is. |
   | `CERTIFICATE_STORAGE_PATH` | (leave unset) | Defaults to `./data/certificates` inside the service. Only used when S3 is not configured — see §6. |
   | `LOG_LEVEL` | `info` | `debug` is too noisy in production. |
   | `EMAIL_PROVIDER` | `resend` | Set to `resend` for real mail; leave unset and verification/reset links go to the server log. See §6. |
   | `EMAIL_API_KEY` | Resend API key | Free tier: 100 emails/day at resend.com. Required when `EMAIL_PROVIDER=resend`. |
   | `EMAIL_FROM` | verified sender address | Resend requires a verified sender domain (or its sandbox onboarding address) before real mail delivers. |
   | `STORAGE_PROVIDER` | `s3` | Default; only used when bucket + keys below are set. |
   | `STORAGE_BUCKET` | bucket name | S3 bucket (AWS free tier 5 GB) or Cloudflare R2 bucket (free 10 GB). Leave unset for local-disk storage. |
   | `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | bucket credentials | Required when `STORAGE_BUCKET` is set. |
   | `STORAGE_ENDPOINT` | (leave unset for AWS) | Set to the R2 endpoint URL for Cloudflare R2 or another S3-compatible service. |
   | `REDIS_URL` | `rediss://...` | Upstash Redis free tier (or Redis Cloud free 30 MB). When set, rate limits are shared across instances; when unset, the in-memory limiter is used (single instance only). |

   Every variable in this table appears in `backend/.env.example`
   (placeholders only). The only CORS variable is `FRONTEND_URL` —
   there is no `CORS_ORIGIN` variable in this codebase.
4. Deploy. Watch the log: a successful deploy ends with the server
   listening and the readiness probe returning `ready`.
5. Note the service URL, e.g. `https://df-learn-api.onrender.com`.
   The API base is `<url>/api/v1`.

## 4. Vercel — frontend

1. https://vercel.com → **Add New → Project** → import the same
   GitHub repo.
2. Settings:
   - **Framework Preset:** Vite (auto-detected).
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build` (runs `tsc -b && vite build`).
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
3. **Environment variables** (Vercel → Settings → Environment
   Variables, scope Production):

   | Variable | Value |
   | --- | --- |
   | `VITE_API_URL` | `https://<your-render-service>.onrender.com/api/v1` |

   `VITE_API_URL` is inlined into the JavaScript **at build time** —
   changing it requires a redeploy of the frontend (Vercel →
   Deployments → Redeploy). Locally it can stay unset: the Vite dev
   server proxies `/api` to `http://localhost:5000`.
4. Deploy. Note the URL, e.g. `https://df-learn.vercel.app`.
5. Go back to Render (§3) and set `FRONTEND_URL` to that exact URL,
   then redeploy the backend (Render → Manual Deploy). Until the two
   URLs match, the browser blocks API calls (CORS).

## 5. Post-deploy verification checklist

Run these against the live URLs. Every step must pass before the
deployment is called done.

```bash
API=https://<your-render-service>.onrender.com/api/v1

# 1. Liveness + readiness
curl -s $API/health            # {"success":true,...} — 200 while the process runs
curl -s $API/health/ready      # 200 only when MongoDB is connected; 503 while Atlas is paused

# 2. Register + login (unverified email still logs in — Sprint 2 design)
curl -s -X POST $API/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Smoke Test","email":"smoke@example.com","password":"SmokePass1"}'
# -> 201 with the user; login with the same credentials -> 200 + access token

# 3. Public catalog is reachable without auth
curl -s "$API/courses?limit=5"   # 200, empty list is fine on a fresh database

# 4. Paid enrollment is refused cleanly (no payment flow yet)
#    Create a course with price > 0 as an instructor, then enroll:
curl -s -X POST $API/courses/<courseId>/enroll -H "Authorization: Bearer <token>"
# -> 400 "Paid enrollment is not available yet"
```

Then in the browser, as a real user:

5. Open the Vercel URL → sign up → log in → browse the catalog.
6. As an instructor: create a free course → add a section + lesson →
   submit → (as admin) approve → publish.
7. As a student: enroll → open the lesson → mark all lessons
   complete → the certificate appears on the Certificates page.
8. Open the certificate's public verification link in a private
   window (no login) → it shows the holder name, course title and
   issue date. A made-up certificate id shows a 404.
9. As an admin: open the admin dashboard → overview numbers,
   30-day trends chart and audit log all load with real data.

If step 1 readiness is 503, check Atlas first (cluster paused?),
then the Render log for `Invalid environment configuration`.

## 6. Known production limitations (read before going live)

- **Certificate PDFs live on S3 when configured, else local disk**
  (`CERTIFICATE_STORAGE_PATH`, default `./data/certificates`). Set
  `STORAGE_PROVIDER=s3` + `STORAGE_BUCKET` + keys (and `STORAGE_ENDPOINT`
  for R2) to store PDFs in S3/R2, where they survive redeploys. No card?
  Use Supabase Storage (free 1 GB, no credit card, S3-compatible):
  supabase.com -> new project -> Storage -> New bucket (private) ->
  Project Settings -> Storage -> enable the S3 protocol -> New access
  key, and set `STORAGE_ENDPOINT` to
  `https://<project-ref>.supabase.co/storage/v1/s3`. Without
  S3, Render's free-tier disk is ephemeral: a redeploy or a service
  restart can delete issued PDFs. The certificate *records* (ids, holder,
  course) live in MongoDB and survive; only the PDF file can be lost,
  and it is regenerated from the record on demand in a later release.
- **Email is sent through Resend when configured.** Set
  `EMAIL_PROVIDER=resend` + `EMAIL_API_KEY` (free tier: 100 emails/day)
  + `EMAIL_FROM` (a verified sender domain, or Resend's sandbox
  onboarding address) and verification/password-reset emails go out for
  real. Gmail SMTP works without a domain: `EMAIL_PROVIDER=smtp` (or
  `gmail`) + `SMTP_USER` (the Gmail address) + `SMTP_PASS` (a Gmail
  app password — 16 characters, spaces removed, never the login
  password; Google Account -> Security -> 2-Step Verification ON ->
  App passwords -> "Mail"). Defaults are `SMTP_HOST=smtp.gmail.com`,
  `SMTP_PORT=465`, `SMTP_SECURE=true` (use 587 + `false` for STARTTLS).
  Without a provider the log provider is used: links are written
  to the server log, and users can still register and log in (login is
  not gated on verification).
- **Rate limits are Redis-backed when `REDIS_URL` is set** (Upstash
  free tier or Redis Cloud free 30 MB), shared across instances. Without
  it the in-memory limiter is used, which works per Render instance
  only. A Redis outage fails open (requests are allowed) and is logged.
- **Free-tier sleep.** Render's free service sleeps after inactivity;
  the first request after sleep is slow. The backend reconnects to
  MongoDB automatically (Sprint 9 retry logic).
- **`npm audit` was blocked on the build VM** (registry returns 403
  `policy_denied`). Run `npm audit` in `backend/` and `frontend/` on
  a machine with registry access before the first production deploy
  and fix or document every high/critical finding.
- **Browser E2E is skipped on the build VM** (Hatch Chromium blocks
  localhost navigation). The API-level E2E suite (`npm run test:e2e`)
  is green; un-skip `e2e/full-flow.spec.ts` on a machine with a
  normal Chromium build.

## 7. Production checklist (before going live)

Do all of these in the Render/Vercel dashboards — no code changes
are needed for any of them. The app refuses to boot on a missing or
invalid required value, so a mistake shows up in the deploy log.

- [ ] `NODE_ENV=production` on Render (seed refuses to run there;
      cookies become `secure`; log level should be `info`).
- [ ] `FRONTEND_URL` = the real Vercel URL, and `VITE_API_URL` = the
      real Render URL + `/api/v1` (they must match exactly, or the
      browser blocks API calls via CORS; changing `VITE_API_URL`
      requires a Vercel redeploy).
- [ ] `MONGODB_URI` = the Atlas connection string (M0 free); Atlas
      Network Access allows `0.0.0.0/0` (Render/Vercel IPs change).
- [ ] `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` = two different
      64-char random strings (never reuse the access secret, never
      reuse the development values).
- [ ] Email — either a free Resend key (resend.com, 100 emails/day):
      set `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY`, and `EMAIL_FROM`
      to a verified sender domain (or Resend's sandbox onboarding
      address); OR Gmail SMTP (no domain needed): set
      `EMAIL_PROVIDER=smtp`, `SMTP_USER` (Gmail address), `SMTP_PASS`
      (Gmail app password — Google Account -> Security -> 2-Step
      Verification ON -> App passwords -> "Mail"; 16 characters,
      spaces removed, never the login password), and `EMAIL_FROM` to
      the same Gmail address. Without either, verification/reset
      links only go to the log.
- [ ] S3 bucket (AWS free tier 5 GB), Cloudflare R2 bucket (free
      10 GB, needs a card on file), or Supabase Storage bucket (free
      1 GB, NO card needed — S3-compatible; set `STORAGE_ENDPOINT` to
      `https://<project-ref>.supabase.co/storage/v1/s3`) + keys: set
      `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY`,
      `STORAGE_SECRET_KEY` (and `STORAGE_ENDPOINT` for R2/Supabase). Without
      these, certificate PDFs live on ephemeral Render disk.
- [ ] Free Redis URL (Upstash free tier or Redis Cloud free 30 MB):
      set `REDIS_URL` so rate limits are shared across instances.
      Without it, the in-memory limiter is used.
- [ ] `AI_API_KEY` (or `GEMINI_API_KEY`) set if AI features are
      wanted — model default is `gemini-3.5-flash-lite`. Without a
      key, AI endpoints return 503 (never fabricated content).
- [ ] `SEED_PASSWORD` changed from the development default, and the
      seed script never run against production (it wipes the
      collections it seeds and refuses `NODE_ENV=production`).
- [ ] `npm audit` run in `backend/` and `frontend/` on a machine
      with registry access (it was blocked on the build VM: registry
      returns 403 `policy_denied`); fix or document every
      high/critical finding.
- [ ] Run the §5 post-deploy verification checklist against the
      live URLs before announcing the launch.

## 8. Rollback

- **Frontend:** Vercel → Deployments → pick the previous deployment
  → Promote to Production.
- **Backend:** Render → select the previous deploy → Rollback, or
  push a revert commit to GitHub (Render auto-deploys on push).
- **Database:** no migrations ship in this release, so a code rollback
  needs no data rollback. Do not run the seed script against a
  production database — it wipes the collections it seeds and refuses
  `NODE_ENV=production` anyway.
