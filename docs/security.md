# DF Learn — Security

## Implemented in Sprint 1

- **Helmet** security headers on every response; `x-powered-by` disabled.
- **Strict CORS allowlist**: only `FRONTEND_URL` is allowed, credentials
  enabled. No wildcard origins.
- **Environment validation**: the server refuses to boot with missing or
  weak critical config (JWT secrets must be ≥ 32 characters).
- **Secrets hygiene**: no secrets in code; `.env` is git-ignored (verified
  in `.gitignore`); only `.env.example` with placeholders is committed.
- **Log redaction**: authorization headers, cookies and password fields
  are redacted from structured logs.
- **Error hygiene**: the central error handler never returns stack traces
  or internal details to clients; unknown errors become a generic
  `INTERNAL_ERROR`.
- **Request size limits**: JSON/urlencoded bodies capped at 1 MB.
- **Request IDs**: every request is traceable (`x-request-id`).

## Planned (later sprints)

| Control | Sprint |
| ------- | ------ |
| Argon2id/bcrypt password hashing, never plaintext | 2 |
| JWT access tokens (short-lived) + rotating refresh tokens in HttpOnly, Secure, SameSite cookies | 2 |
| CSRF protection for cookie-authenticated mutations | 2 |
| Login rate limiting; generic auth errors (no account enumeration) | 2 |
| RBAC middleware: deny by default, server-side role + ownership checks on every protected endpoint; IDOR and privilege-escalation prevention | 2–3 |
| Zod request validation on every endpoint; NoSQL-injection-safe queries (Mongoose, no raw `$where`) | 2–3 |
| Secure file uploads: type allowlist, size limits, storage abstraction (no local permanent storage) | 3 |
| Quiz integrity: answers validated server-side, scores never trusted from the client, attempt limits enforced server-side | 5 |
| AI safety: server-side keys only, structured output validation, per-user quotas, prompt-injection defenses for uploaded content | 6 |
| Audit logging for sensitive admin actions | 8 |
| Full security audit + dependency review | 9 |

## Rules that always apply

Never hardcode secrets; never commit `.env`; never expose AI keys; never
trust client-supplied roles, scores or completion flags; never render
unsafe HTML without sanitization; never return sensitive user data or
internal errors to clients.
