# NEXORA — Production Architecture & Deployment Guide

## Architecture at a glance

```text
Browser
  └─ React + TypeScript SPA (Vercel)
       └─ HTTPS /api/v1 requests
            └─ FastAPI service (Render or Google Cloud Run)
                 ├─ MongoDB Atlas
                 ├─ Google Gemini API
                 └─ MongoDB-backed automation outbox
                      └─ n8n → email and workflow integrations
```

- **Frontend:** React Router, Redux Toolkit, and Axios. Vercel serves the static frontend; `VITE_API_BASE_URL` selects the API origin.
- **API:** FastAPI on Render or Cloud Run, using an async PyMongo client. Existing `/api/v1` routes remain the public API contract. JWT access tokens are short-lived; refresh tokens are rotated, stored hashed in MongoDB, and delivered in an HttpOnly cookie.
- **Data:** MongoDB Atlas stores users, jobs, applications, resumes and analyses, interviews, refresh tokens, rate-limit windows, the automation outbox, callback deduplication records, and audit logs. Startup creates the required indexes idempotently and logs index conflicts for operators to resolve.
- **AI:** The API calls Gemini for resume analysis and mock interviews with bounded timeouts, validated output, prompt-injection boundaries, and per-user usage quotas.
- **Automation:** API events are persisted before delivery. Workers retry transient n8n delivery failures with bounded backoff and stable event IDs. Existing event names and payload shapes—including `application.created`, `application.status_updated`, `application.submitted`, and `interview.completed`—must remain compatible.
- **Operations:** Request IDs flow into structured, redacted logs. `/api/v1/health` and `/api/v1/health/ready` report MongoDB connectivity. GitHub Actions runs backend and frontend checks on pushes and pull requests.

## Domains, reverse proxy, and refresh cookies

Use HTTPS everywhere. For this deployment, serve the SPA at `https://www.nexorajobsai.com` and the API at `https://api.nexorajobsai.com`. These are separate origins but same-site subdomains:

1. Add `www.nexorajobsai.com` to the Vercel project and `api.nexorajobsai.com` to the Render web service. Apply the DNS records provided by each platform at your DNS provider; avoid guessing CNAME targets, since the platform dashboard shows the correct values for the project.
2. Set the Vercel Production environment variable `VITE_API_BASE_URL=https://api.nexorajobsai.com/api/v1`. This is a public API URL, not a secret. Vite embeds it at build time, so redeploy after changing it.
3. Set Render `FRONTEND_URL=https://www.nexorajobsai.com` and `COOKIE_SECURE=true`. The `render.yaml` blueprint supplies these values. Add any additional frontend origins as exact comma-separated origins only when needed.
4. The refresh cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, and scoped to `/api/v1/auth`; frontend JavaScript must not read or write it. The API client sends credentials for refresh requests.
5. Keep `allow_credentials` enabled only with explicit frontend origins. Never use a wildcard CORS origin with credentialed requests. The apex `https://nexorajobsai.com` is not allowed unless you add it explicitly to `FRONTEND_URL`.
6. Verify `https://api.nexorajobsai.com/api/v1/health` after Render provisions its domain and TLS certificate.

Vercel Preview deployments use different origins and are not included in the production CORS allowlist by default. To test previews against this API, add a specific trusted preview origin to Render `FRONTEND_URL`, or use a separate staging API and frontend domain. Do not use wildcard origins with credentials.

Configure SPA fallback routing on Vercel so direct navigation to React Router paths returns the app entry point. Configure the API proxy so it does not rewrite, remove, or duplicate `/api/v1`.

## Environment configuration

Set secrets through the deployment platform’s encrypted environment-variable store, not source control. The backend template is [`backend-python/.env.example`](./backend-python/.env.example); the frontend template is [`frontend/.env.example`](./frontend/.env.example).

| Variable | Service | Purpose |
|---|---|---|
| `MONGODB_URI` | API | Atlas connection URI; use a least-privilege application user and TLS. |
| `JWT_SECRET` | API | Strong signing secret, at least 32 characters. Treat rotation as a forced access-token invalidation event. |
| `GEMINI_API_KEY` | API | Server-side Gemini credential; never expose it as a `VITE_` variable. |
| `N8N_WEBHOOK_URL` | API | Base/legacy n8n webhook endpoint, where configured. |
| `N8N_WEBHOOK_SECRET` | API + n8n | Shared HMAC secret for signed outbound events and authenticated callbacks. |
| `FRONTEND_URL` | API | Explicit comma-separated frontend origins for credentialed CORS; no wildcards or paths. |
| `COOKIE_SECURE` | API | Set `true` in production over HTTPS. If omitted, it defaults on in `ENVIRONMENT=production`. |
| `VITE_API_BASE_URL` | Frontend | Public API base URL, including `/api/v1`; it must not contain credentials or server secrets. |

`N8N_APPLICATION_WEBHOOK_URL` and `N8N_STATUS_WEBHOOK_URL` can route application and status events separately. `ENVIRONMENT`, `MONGODB_DATABASE`, `GEMINI_MODEL`, and `GEMINI_TIMEOUT_SECONDS` are also available. Keep only the variables needed by each deployed service.

## MongoDB Atlas backup, recovery, and indexes

- Enable Atlas automated backups/PITR at a retention level aligned to the business recovery objective. Decide and document RPO/RTO with the service owner; do not assume a backup is usable until a restore has been tested.
- Schedule periodic point-in-time or snapshot restore drills into an isolated cluster. Validate login, representative reads/writes, indexes, and the outbox/audit collections before accepting the restore.
- Restrict Atlas network access to deployment egress/private networking where supported. Use a dedicated application DB user with only the required database privileges, TLS, and encryption at rest.
- `ensure_indexes` creates named indexes on startup. Unique-index creation can fail when legacy duplicates exist; the API logs a warning rather than failing startup. Monitor those warnings, identify and resolve duplicate records through a reviewed migration, then verify the index is present. Do not silently drop a conflicting index.
- Preserve the unique email, job/candidate application, and candidate/job saved-job indexes. Keep TTL indexes on expired refresh tokens and rate-limit records. Review index usage and query plans after material query changes.
- Retain audit events and outbox delivery status according to operational and regulatory needs. Do not apply a TTL policy to audit history without an approved retention policy.

## Secret rotation and incident checklist

1. Create a replacement secret in the relevant provider; do not put it in a commit, issue, build log, or client-side variable.
2. For `JWT_SECRET`, plan for current access tokens to become invalid. Deploy the new value, verify refresh/login behavior, and communicate the resulting re-authentication if required.
3. Rotate the n8n HMAC key in a coordinated window: update the callback verifier and API sender together, verify signatures and event delivery, then remove the prior key. The current single-secret configuration does not provide a dual-key overlap period.
4. Rotate the Atlas application-user password and update the API deployment secret. Confirm connectivity before revoking the old credential.
5. Rotate the Gemini key in Google AI Studio/Cloud, update the API environment, and verify a bounded test request without logging the key or resume contents.
6. Set `COOKIE_SECURE=true` and confirm HTTPS termination, CORS origin, and the refresh cookie flags in browser developer tools.
7. Redeploy services after environment changes, verify health/readiness and structured request-ID logs, and retain the prior deployment for rollback.
8. Revoke exposed credentials immediately, inspect audit and provider logs, and document the incident and rotation completion.

## Five-phase security and architecture upgrade

| Phase | Delivered changes | Verification at phase completion |
|---|---|---|
| 1 — Authorization and sessions | Live database role/active-user checks; ownership dependencies; hashed refresh-token rotation and replay-family revocation; logout-all; security headers and explicit credentialed CORS; frontend silent refresh. | Backend suite: **31 passed**; frontend typecheck and build passed. |
| 2 — Data and AI hardening | Idempotent startup indexes; structural PDF validation, page/text limits and safe storage; Gemini timeouts, untrusted-input boundaries, output validation, and safe error handling. | Backend suite: **43 passed**; frontend typecheck and build passed. |
| 3 — Abuse controls and automation reliability | MongoDB-backed distributed rate limits and AI quotas; durable outbox, deterministic event IDs, HMAC/timestamp headers, bounded retries, and callback deduplication. | Backend suite: **48 passed**; frontend typecheck and build passed. |
| 4 — Admin and observability | Correlation IDs and redacted structured logs; MongoDB readiness checks; append-only audit repository; database-verified admin APIs and responsive admin portal. | Backend suite: **55 passed**; frontend typecheck and build passed. |
| 5 — Release readiness | Vitest security/regression coverage; lazy-loaded route bundles; push/PR GitHub Actions checks; this deployment and architecture guide; documented cookie configuration; patched vulnerable dependency versions. | Backend: **56 passed**; frontend: **7 Vitest tests passed**, typecheck and production build passed; full `npm audit`: **0 vulnerabilities**. |

The Phase 4 frontend build emitted Vite’s advisory with a 610.37 kB initial JavaScript chunk. Route-level code splitting reduced the final initial chunk to **379.67 kB**, and the final Vite build emitted no large-chunk warning.

## Final Phase 5 verification

Results from the final local run:

- Backend: `python -m pytest -q` — **56 passed**, 2 dependency deprecation warnings.
- Frontend typecheck: `npm run typecheck` — passed.
- Frontend Vitest: `npm test` — **3 test files, 7 tests passed**.
- Frontend production build: `npm run build` — passed; initial JavaScript chunk **379.67 kB**, no chunk-size warning.
- Dependency audit: `npm audit` — **0 vulnerabilities** after updating patched dependency versions within the existing semver ranges.
