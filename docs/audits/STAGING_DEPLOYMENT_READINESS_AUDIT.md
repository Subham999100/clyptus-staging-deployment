# Clyptus Job Portal — Staging Deployment Readiness Audit

- **Branch / commit audited:** `main` @ `94f7e9e` (Merge PR #27), working tree clean at start
- **Audit date:** 2026-11-01
- **Mode:** audit only. No application code, `.env`, database data or migrations were changed. No commits, no deploys. `backend/.env` was never opened (only variable *names* were listed).
- **Method:** I ran the backend and frontend checks myself. Static review of security, AI interview, storage/email and frontend/API integration was delegated to three read-only sub-reviews, and I spot-checked the highest-impact claims (marked **[verified]**). Everything else is marked as reviewer-reported. Static review was sampling-based, not exhaustive.

---

## Section 1 — Executive summary

| Item | Result |
|---|---|
| **Overall readiness score** | **4.8 / 10** |
| Internal testing readiness (private/local, trusted testers) | **6.0 / 10** |
| Public / externally exposed staging readiness | **3.0 / 10** |
| **Deployment decision** | **NOT APPROVED** |

**Top reasons**
1. **No deployable artifact.** There is no application Dockerfile (backend or frontend), no reverse proxy/TLS config, and no app services in Compose. `docker/README.md` references a `Dockerfile.backend` that does not exist in the repo or its history under that name **[verified]**. Compose runs only Postgres with `postgres/postgres` credentials. A clean-Ubuntu deploy cannot be reproduced from a fresh checkout. (Gate: *missing essential runtime configuration*.)
2. **Email is a stub that reports success.** `EmailService.sendMail` only logs `[TODO: EMAIL DISPATCH]` and returns `true` **[verified]**. Offer emails, team invites and outreach never leave the system. AI interview invitations send no email at all; recruiters must copy links by hand.
3. **Security blockers.** A sensitive database dump (users incl. bcrypt hashes, candidate emails/phones, session token hashes) is committed to git **[verified]**. The seed hardcodes a super-admin password and re-running it resets that password **[verified]**. The rate limiter is per-process and spoofable via `X-Forwarded-For`. There is no platform-admin lockout and no refresh token (1-day access tokens).
4. **Core candidate features are fake.** Saved Jobs and Notifications are localStorage mocks with no backend. The Companies page silently shows mock data on API failure.
5. **Good news.** Build, typecheck and tests are green. The migration set is consistent. The AI interview module uses real Gemini/Groq output with no mock fallback in scoring. Org-scoped access control looks sound where checked.

The score would be about 7 if only the code were judged. It is held down by deployability, integrations and security hygiene, and the safety gates override the number regardless.

---

## Section 2 — Category scorecard

| Category | Score | Weight | Weighted | Evidence |
|---|---:|---:|---:|---|
| Backend and API reliability | 5.0 | 15% | 0.75 | `tsc` and 998 tests pass. But: no health endpoint, no `enableShutdownHooks`, no request timeout, hand-rolled headers (no helmet), Prisma swallows an initial DB connection failure (`prisma.service.ts` `onModuleInit` catches and warns), Swagger always on, `forbidNonWhitelisted:false`. Runtime API behaviour **NOT VERIFIED** (server never started). |
| Database and migration safety | 6.0 | 10% | 0.60 | 35 migrations, `prisma migrate status` → "Database schema is up to date" (local DB). Maintenance leases are cross-instance safe, raw SQL parameterised. Minus: no pool config, sensitive dump committed, no backup/restore procedure, `prisma migrate dev` is the documented path (`INSTRUCTION.md`) instead of `migrate deploy`. Fresh-DB `migrate deploy` is run in CI only. |
| Candidate and recruiter workflows | 5.0 | 15% | 0.75 | Recruiter routes matched backend on method+path. Candidate saved jobs / notifications are mocks (FE-01), dead org-invite route (FE-02), no email delivery, no refresh handling. No end-to-end browser run was performed. |
| AI Interview functionality | 7.0 | 15% | 1.05 | Real Gemini/Groq output, 503 when key missing, verbatim-evidence validation, strong invitation-token design, practice/recruiter separation. Minus: no invitation email, recording MIME/size checks weak, failed assessment stored as score 0, all provider tests mocked, nothing verified live. |
| Security | 3.5 | 15% | 0.525 | See Section 3 (SEC-01…). Two High confirmed items plus hygiene gaps. |
| Docker and Ubuntu deployment | 1.5 | 10% | 0.15 | No Dockerfiles, no proxy/TLS, default DB creds, DB port published, no app health checks, no rollback/backup strategy. Compose Postgres has a healthcheck, restart policy and a volume. |
| Frontend readiness | 7.0 | 5% | 0.35 | typecheck, build, 449 tests pass. Minus: no root error boundary on candidate/public routes, null Suspense fallbacks, no 404 page, 1.4–1.8 MB images. |
| Performance and stability | 5.0 | 5% | 0.25 | Static risks only (below). No measurements were taken. |
| CI/CD and automated testing | 4.5 | 5% | 0.225 | CI: backend typecheck, unit tests, `migrate deploy`, build; frontend typecheck, build. Missing: frontend tests, lint, dependency audit, image builds, smoke tests, real-DB suites. |
| External integrations | 3.0 | 5% | 0.15 | Email stub; `CloudStorageService` is always local disk; Gemini/Groq/R2 never exercised live; payment webhook verified by code review only. |
| **Overall** | | 100% | **4.80** | → "Below 5: Not ready for staging" |

---

## Section 3 — Confirmed issues

"Verified" = I confirmed it directly in the repo. "Reported" = from the delegated static review; line numbers are approximate.

### Critical / blocking

**DEP-01 — No deployable artifacts (Critical, blocks staging) [verified]**
- Description: no backend/frontend Dockerfile, no nginx/Caddy config, no TLS, Compose is DB-only. `docker/README.md` lists `Dockerfile.backend` and a "NestJS Backend" service that don't exist. `.dockerignore` exists but nothing consumes it.
- Root cause: deployment assets never committed (an earlier Dockerfile only appears in reverted/other history commits).
- Files: `docker/docker-compose.yml`, `docker/README.md`, `backend/.dockerignore`.
- Impact: cannot reproduce a deploy from a fresh checkout. No frontend hosting; no WebSocket proxying (org realtime uses sockets).
- Fix: add multi-stage backend Dockerfile (incl. ffmpeg if the README claim is real), frontend build + nginx image, a production compose file with a private network, reverse proxy with TLS and WebSocket upgrade, healthchecks, restart policies, and a `prisma migrate deploy` step.

**SEC-12 — Sensitive DB dump committed to git (High→Critical for an exposed repo, blocks) [verified]**
- Evidence: `backend/clyptus_backup.sql` (tracked, UTF-16, ~660 KB, from commit `4d1e21a`). Parsing it shows `users` (19 rows, `passwordHash` column), `candidates` (6, email/phone), `candidate_profiles` (5), `organisation_applications` (8, contact/owner email+phone), `platform_sessions` (57, `tokenHash`), `audit_logs` (260). The delegated reviewer said it contained no users table; that was wrong.
- Impact: credential hashes and personal data are in git history. Anyone with repo access can offline-crack hashes.
- Fix: untrack and purge from history (filter-repo/BFG), rotate every account in the dump and invalidate sessions, add `*.sql` dumps to `.gitignore`, move backups to encrypted storage.

**SEC-01 — Hardcoded super-admin password; seed overwrites it (High, blocks) [verified]**
- Evidence: `backend/prisma/seed.ts:16` hashes the literal `SuperAdmin@123456!` for `superadmin@clyptus.platform`; the upsert `update:` branch (`:27`) also sets `passwordHash`.
- Impact: known credential on the highest-privilege account; re-running the seed on staging resets it and reactivates the account.
- Fix: read from an env var and refuse to run if unset or in production without it; never set `passwordHash` in `update`; force `mustChangePassword`.

**INT-01 — Email delivery is simulated (High, blocks for invitation/offer flows) [verified]**
- Evidence: `backend/src/integrations/email/email.service.ts:29-31` logs and `return true`. `nodemailer` is a dependency but unused. Callers: offers, outreach, team invites, engagement. AI interview invitations create in-app events only (`campaigns.service.ts`, `applications.service.ts`, reported).
- Impact: users see "sent" but nothing is delivered; no retry, outbox or dedupe.
- Fix: implement SMTP/provider send with an outbox table, retries and idempotency key; surface failures; add invitation emails; HTML-escape interpolated values.

### High

**SEC-03 — Rate limiting is in-memory and bypassable (High) [reported]**
- `src/common/guards/rate-limiter.guard.ts:32-60` per-process `Map` keyed by `ip:path`, IP from client-controlled `x-forwarded-for`; no `trust proxy` in `main.ts`. Applied only to candidate login/register, platform login, public org application. `POST /org/auth/login` uses a separate per-process counter whose email key allows lock-out of a victim. Public interview-link preview, org invitation accept and Gemini/STT endpoints are unthrottled.
- Fix: global `@nestjs/throttler` with a shared store, `trust proxy`, per-account throttling.

**SEC-04 — Platform admin login: no lockout, timing user-enumeration (High) [reported]**
- `platform-auth.service.ts:53-113` logs failures but never counts/locks; unknown email returns before any hash compare (`:66-69`) while org/candidate logins use `DUMMY_HASH`.
- Fix: failed-attempt counter + `lockedUntil`, dummy-hash compare, 2FA for platform admins.

**SEC-05 — No refresh tokens; 1-day access JWT; tokens in browser storage (Medium-High) [reported]**
- `configuration.ts:25` default `1d`. Candidate token is in `localStorage`; org/platform in `sessionStorage`. Server-side session rows with `revokedAt` are sound. A candidate is logged out on expiry (FE-03).
- Fix: short-lived access token + rotating refresh token (httpOnly cookie); revoke all sessions on password change.

**STO-01 — `CloudStorageService` is always local disk (High for multi-instance) [verified in code]**
- `storage.service.ts:44-57` selects `LocalStorageProvider` for any provider type, with a warning that the AWS SDK isn't bundled (it is in `package.json`). Callers include candidate resume/profile/video-profile, recruiter and org verification services. Recordings use a separate R2 service and are fine.
- Impact: files written via this service are lost on container rebuild and invisible to a second instance. Which uploads hit this path in production is **NOT VERIFIED**.
- Fix: implement the R2/S3 provider behind `IStorageProvider`, or fail startup when R2 is configured but local is used.

**FE-01 — Candidate Saved Jobs and Notifications are localStorage mocks (High) [reported]**
- `frontend/src/portals/candidate/lib/api.ts:370-495`; no backend candidate saved-jobs/notification controllers exist (notifications only under `org/*`).
- Impact: data is device-local; candidates never get real notifications; the audit scope lists both as required features.
- Fix: implement endpoints or hide the pages.

**FE-02 — Dead invitation route (High for org onboarding) [reported]**
- `frontend/src/services/auth.service.ts:39` posts to `/auth/organisation-invitations/accept`; backend exposes `org/invitations/accept`. Page `OrganisationInvitation.tsx` is routed at `/organisation-invitation`.

### Medium

| ID | Issue | Evidence | Fix |
|---|---|---|---|
| OPS-01 | No health/readiness endpoint; no `enableShutdownHooks` (SIGTERM won't run `onModuleDestroy`); no server request timeouts; no helmet; CSP allows `'unsafe-inline'` scripts [verified absent via grep] | `backend/src/main.ts` | Terminus `/health`, shutdown hooks, `server.requestTimeout`, helmet |
| OPS-02 | `PrismaService.onModuleInit` catches connect errors and only warns, so the app can start healthy-looking without a DB; no pool settings on the datasource | `backend/src/database/prisma.service.ts` | Fail fast; set `connection_limit`/`pool_timeout` in `DATABASE_URL` |
| SEC-07 | Env validation covers only `JWT_SECRET` in production; no `DATABASE_URL`, CORS, mail, R2, Gemini, webhook-secret checks | `src/config/configuration.ts` | Joi/zod schema at boot |
| SEC-08 | CORS always allows `localhost:3000/5173/5174` with credentials | `main.ts:62-75` | Add only when not production |
| SEC-09 | Swagger `/api/docs` always on | `main.ts:99-110` | Disable/guard in production |
| SEC-10 | `forbidNonWhitelisted:false`, implicit conversion on; org team password only `MinLength(8)` vs candidate complexity rule | `main.ts:79-86`, `org/team/dto.ts` | Tighten |
| SEC-02 | Default demo org password `Clyptus@2026` fallback, printed to console | `prisma/seed-org.ts:18,217`, `seed-demo-second-org.ts:25` | Require env; block in production |
| SEC-06 | Upload-signing HMAC secret has a hardcoded fallback | `video-profile.service.ts:106-112` | Throw if unset; dedicated secret |
| SEC-HTML | Unescaped interpolation in HTML emails (`details`, `targetName`) | `email.service.ts:39`, `platform-organisation.service.ts:~1070`, `team.service.ts:~585` | Escape all values |
| AI-04 | Recording MIME check is a reversed prefix match (`allowed.startsWith(cleanMime)`), so any prefix passes; video content is not sniffed | `ai-interview/recording.service.ts:183-185` | Exact set lookup, re-check on complete |
| AI-05 | Recording size cap enforced only after upload (expected size optional) | `r2-storage.service.ts:149`, `recording.service.ts:194,404-418` | Require and sign `expectedSizeBytes` |
| AI-B1 | Failed assessment persisted as `overallScore: 0` with legacy dimension keys | `candidate-ai-interview-assessment.service.ts:543-556,1039` | Nullable score; exclude FAILED from ranking/averages |
| FE-03 | No refresh handling in candidate/org clients; candidate blob download bypasses 401 handler | `candidate/lib/api.ts:98-103,179` | Tied to SEC-05 |
| FE-04 | Companies page shows `MOCK_COMPANIES` on error/empty | `CompaniesPage.tsx:23,70-77` | Remove fallback |
| FE-05/06 | No 404 page (unknown routes redirect to `/`), no root error boundary, candidate/public routes can white-screen on render or stale-chunk errors | `routes/index.tsx`, `App.tsx` | Root boundary + chunk-reload |
| DB-01 | Documented setup uses `prisma migrate dev`; no documented `migrate deploy`, backup or restore process | `INSTRUCTION.md`, `package.json` | Document and script |

### Low

AI-B2 no retry on first question-generation call; AI-B3/B4 Groq 401/403 does not fall back to Gemini, STT provider not recorded; AI-A8 single transcript/link key without key-version prefix; AI-A2 `GeminiAiService` returns a hardcoded string; FE-07 `fallback={null}` Suspense; FE-08 10 s platform client timeout; FE-09 11 `console.log` calls (some log upload responses); FE-10 "coming soon" placeholders and a dev-facing "not implemented" list in `OrganisationDetails.tsx:152-162`; FE-11 `/onboarding` not wrapped in a protected route (backend still enforces); FE-12 1.4–1.8 MB images; MediaPipe loads from jsDelivr `@latest` and Google storage at runtime (`useFaceAttentionDetector.ts:114-128`), so it is unpinned; setup scripts `setup_db.sh` set `postgres/postgres` and a `host all all all md5` rule; many ad-hoc debug scripts under `backend/scripts`.

---

## Section 4 — Test results

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | **PASS** (exit 0) |
| Backend Jest (`--testPathIgnorePatterns real-concurrency`, same as CI) | **PASS**: 79 suites passed, 1 skipped (80 total); **998 tests passed, 7 skipped** (1,005 total); 184.6 s. Historical report was 1,001 passed / 11 skipped / 80+2 suites; the differing numbers are not explained by this run and the real-concurrency suites were excluded, so the old figure is not reproduced. |
| Backend real-DB / concurrency suites (`AI_INTERVIEW_TEST_DATABASE_URL`) | **NOT VERIFIED** (skipped by design; need a disposable `_test` DB) |
| Backend e2e (`test/*.e2e-spec.ts`) | **NOT EXECUTED** |
| Backend `npm run build` (nest build) | **NOT EXECUTED by me** (CI runs it; `dist/` present but not checked for freshness) |
| `prisma migrate status` (read-only) | **PASS**: 35 migrations found, schema up to date on the local dev DB (`localhost:5434`). A fresh-DB `migrate deploy` was **NOT VERIFIED** locally. |
| Backend lint | **NOT EXECUTED** (script exists; not in CI) |
| `npm audit` / dependency vulnerabilities (both packages) | **NOT VERIFIED** (not run; would contact the registry) |
| Frontend `tsc --noEmit` | **PASS** (reported) |
| Frontend `npm run build` | **PASS** (reported). Largest chunks (raw): index 516 KB, pages 411 KB, recharts 383 KB, CandidatePortal 300 KB, AdvancedSearch 183 KB, mediapipe 156 KB. Gzip sizes and chunk warning not captured. |
| Frontend Vitest | **PASS** (reported): 65 files, **449 tests**, 80 s |
| Frontend ↔ backend route matching | Static path+method comparison of 305 backend routes vs 204 unique frontend calls. One real mismatch (FE-02), plus Saved Jobs/Notifications with no backend. Request/response DTO shapes **NOT VERIFIED**. |
| App runtime (start backend/frontend, browser walkthrough) | **NOT EXECUTED** |
| Live Gemini / Groq / R2 / SMTP / Razorpay | **NOT VERIFIED** (no credentials/safe test configuration used) |
| Docker build / compose up | **NOT POSSIBLE** (no Dockerfiles) |
| Concurrent load / performance measurements | **NOT EXECUTED** |

---

## Section 5 — Missing functionality

Essential for staging testing:
- Real email delivery (all categories), including AI interview invitation emails.
- Candidate saved jobs and notifications backend.
- Deployment artifacts (Dockerfiles, proxy/TLS, production compose).
- A real R2/S3 implementation behind `CloudStorageService`.
- Health/readiness endpoints; refresh-token flow.
- Backup and restore procedure.

Not blockers (optional or future):
- **Multi-person detection, tab-switch/fullscreen enforcement and anti-cheat reporting are not implemented.** Face tracking is `numFaces: 1`, an in-browser advisory indicator, not persisted or reported. The assessment prompt forbids using gaze and expression. Do not market this as proctoring, and webcam attention signals say nothing reliable about honesty.
- Candidate video-interview report listing (`profileApi.ts:102` TODO) and the "coming soon" onboarding video card.
- Redis/BullMQ appear in `.env.example` but are not dependencies; Postgres leases are used instead, which is fine.

---

## Section 6 — Deployment prerequisites

**Environment variable names (values intentionally omitted)**
- Core: `NODE_ENV`, `PORT`, `API_PREFIX`, `CORS_ORIGIN`, `CORS_ORIGINS`, `DATABASE_URL`
- Auth: `JWT_SECRET`, `JWT_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN`, `COOKIE_SECRET`
- Payments: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (`STRIPE_*` only if Stripe is used; no Stripe webhook route found)
- R2: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`, `R2_PLAYBACK_URL_TTL_SECONDS`
- Other storage names in `.env.example` (`STORAGE_PROVIDER/BUCKET/REGION/ACCESS_KEY/SECRET_KEY/ENDPOINT`) currently have no working cloud path (STO-01)
- Email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `SECURITY_ALERT_EMAIL` (unused until INT-01 is fixed)
- AI: `GEMINI_API_KEY`, `GEMINI_MODEL` (optional), `GEMINI_SPEECH_MODEL`, `GROQ_API_KEY`, `GROQ_SPEECH_MODEL`, `AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY` (required at scheduler startup, strict format)
- Seeds: `ORG_SEED_PASSWORD` (and, after SEC-01, a super-admin password variable)
- Optional/unused: `REDIS_URL`, `BULLMQ_REDIS_URL`, `OPENSEARCH_*`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `PROMETHEUS_METRICS_PATH`, `RATE_LIMIT_TTL`, `RATE_LIMIT_MAX`
- Frontend build: `VITE_API_URL` (defaults to `/api/v1`, so same-origin proxying works)
- Also an undefined setting: the `.env.example` files are inconsistent (`.env.example` at root, `backend/.env.example`, `backend/recruiter-email.env.example`); consolidate.

**Infrastructure**
- Ubuntu LTS host, Docker Engine + Compose plugin, non-root deploy user, firewall exposing only 80/443.
- PostgreSQL 15/16 on a private network with a strong non-default password, a persistent volume, no published host port, and scheduled encrypted `pg_dump` with tested restore.
- Reverse proxy (nginx/Caddy) with TLS, WebSocket upgrade for `/socket.io`, `client_max_body_size` sized for uploads, `X-Forwarded-*` headers, and a matching `trust proxy` setting.
- Node 20 runtime image (CI uses 20); ffmpeg if required by the media path.
- Cloudflare R2 bucket with CORS for browser PUT/GET from the staging origin, private access, and lifecycle rules.
- SMTP/transactional email provider with SPF/DKIM for the sending domain.
- Outbound access to Gemini, Groq, R2, and the jsDelivr/Google model hosts (or self-host the MediaPipe assets).

---

## Section 7 — Prioritized remediation roadmap

### P0 — Must fix before deploying

| ID | Change | Acceptance criteria |
|---|---|---|
| DEP-01 | Add backend and frontend Dockerfiles, proxy+TLS, production compose (DB private, non-default creds, healthchecks, restarts, volumes, `migrate deploy`) | On a clean Ubuntu VM: `git clone`, set env, `docker compose up -d` brings up all services healthy; `https://` login page loads; `docker compose down && up` preserves data; DB port not reachable externally |
| SEC-12 | Remove `clyptus_backup.sql` from the tree and history; rotate affected credentials; ignore dumps | `git log --all -- '*.sql'` shows no dump; repository scan finds no hash/PII; affected accounts rotated and sessions revoked |
| SEC-01 / SEC-02 | Seed passwords from env, never overwritten, blocked in production | Seed fails without the env var; re-running seed leaves an existing admin password hash unchanged (test); no literal credentials via `git grep` |
| OPS-01 / OPS-02 | `/health` (liveness + DB readiness), `enableShutdownHooks`, fail-fast DB connect, pool settings, server timeouts | `GET /health` 200 healthy and 503 with DB down; `SIGTERM` closes Prisma cleanly (log/test); app exits non-zero when DB unreachable at boot |
| SEC-07 | Boot-time schema validation of all required env vars | Starting with any required var missing fails with a clear named error; documented list matches Section 6 |
| SEC-09 / SEC-08 | Disable Swagger and localhost CORS in production | Production `/api/docs` returns 404; CORS rejects `localhost` origins when `NODE_ENV=production` |

### P1 — Must fix before inviting external testers

| ID | Change | Acceptance criteria |
|---|---|---|
| INT-01 | Real email provider with outbox, retry, idempotency; invitation emails; escape HTML | An invite reaches a real mailbox; provider failure is visible to the caller and retried; duplicate send suppressed; unit + one live integration test in a sandbox account |
| SEC-03 / SEC-04 | Global shared-store throttling, `trust proxy`, per-account lockout, dummy-hash on platform login | Spoofed `X-Forwarded-For` no longer resets limits; N failed logins lock the account; test for each login surface |
| SEC-05 | Short access token + refresh rotation; revoke sessions on password change | Expired access token refreshes silently; refresh reuse revokes the family; password change invalidates other sessions |
| STO-01 | Real R2/S3 provider for `CloudStorageService` (or startup failure) | Upload on instance A downloads on instance B; container restart keeps files |
| FE-01 / FE-02 / FE-04 | Backend for saved jobs/notifications (or hide), fix invitation route, remove mock fallback | Saved job persists across browsers; notification appears from a backend event; invite accept works end-to-end |
| AI-04 / AI-05 / AI-B1 | Exact MIME allow-list, mandatory signed size, nullable failed score | Disallowed MIME rejected at sign time; oversized PUT rejected by the signed URL; FAILED sessions excluded from rankings |
| AI-live | Run a live smoke test of Gemini, Groq and R2 in a test project | Question generation, STT, assessment and a recording round-trip succeed with real keys; results logged as evidence |
| CI | Add frontend tests, lint, `npm audit`, Docker image build, real-DB suite against a service container, post-deploy smoke test | All gates required on PRs |

### P2 — Can fix during staging
Helmet and tighter CSP, `forbidNonWhitelisted`, org password policy, upload-signing secret, org-login lockout DoS, root error boundary + 404 page + Suspense fallbacks, chunk-reload handling, image compression, pin/self-host MediaPipe assets, Groq→Gemini fallback on auth errors, retry on first question generation, key-versioning for transcript key, remove `console.log`, remove "coming soon" and dev-facing text, number-of-files limits on photo/cover uploads, backup/restore runbook.

### P3 — Future production improvements
2FA for platform admins, Sentry/OTel, Redis caching, observability dashboards, load testing, bundle splitting for recharts, CDN for assets, retention/purge policy documentation, secret manager integration, blue/green rollback.

---

## Section 8 — Final deployment checklist

| Gate | Status |
|---|---|
| Backend typecheck | PASS |
| Backend unit tests | PASS (998 passed / 7 skipped) |
| Backend production build | NOT VERIFIED (not run in this audit) |
| Frontend typecheck / build / tests | PASS (reported) |
| Migrations consistent with schema (local DB) | PASS |
| Fresh-DB `migrate deploy` | NOT VERIFIED locally (CI step exists) |
| Application Docker images | **FAIL** (none) |
| Reverse proxy + TLS + WebSocket | **FAIL** (none) |
| Non-default DB credentials / DB not exposed | **FAIL** (`postgres/postgres`, port 5434 published) |
| Health endpoint / graceful shutdown | **FAIL** |
| Env validation | **FAIL** (JWT only) |
| No secrets/PII in repo | **FAIL** (DB dump; hardcoded seed passwords) |
| Super-admin default credential removed | **FAIL** |
| Rate limiting effective behind a proxy | **FAIL** |
| Refresh-token / session strategy | **FAIL** |
| Payment webhook signature verification | PASS by code review; NOT VERIFIED live |
| Cross-organisation isolation | PARTIAL: sampled services scoped correctly; full coverage NOT VERIFIED |
| Email delivery | **FAIL** (stub) |
| R2 recordings | PASS by code review; NOT VERIFIED live |
| Resume/profile file storage multi-instance | **FAIL** (local disk) |
| AI scoring uses real AI evidence | PASS by code review; NOT VERIFIED live |
| Candidate Saved Jobs / Notifications | **FAIL** (mock) |
| Dependency vulnerability scan | NOT VERIFIED |
| CI covers frontend tests, lint, audit, image build, smoke test | **FAIL** |
| Backup and restore procedure | **FAIL** (none) |
| Rollback strategy | **FAIL** (none) |

---

## Section 9 — Final verdict

1. **Real staging readiness score:** **4.8/10** overall; 3/10 for externally exposed staging; 6/10 for private internal testing on a developer-run stack.
2. **Can we deploy the current code today?** No. There is nothing to deploy, since no app images or proxy exist, and several safety gates trip.
3. **What will likely break if deployed now?** Anything depending on email (invites, offers, outreach) will appear to succeed and deliver nothing. Resumes/photos stored via the local-disk provider will vanish on redeploy or be missing on a second instance. Candidates will be logged out when the token expires. Saved jobs/notifications will not persist or sync. The app can start with the DB down without failing. Rolling restarts won't drain cleanly. Org invite links pointing at `/organisation-invitation` will fail.
4. **Security risks to resolve:** committed DB dump with hashes/PII; hardcoded and resettable super-admin password; spoofable in-memory rate limiting; no lockout on platform login; 1-day access tokens with no refresh; always-on Swagger and localhost CORS; weak env validation; unescaped HTML email interpolation; weak recording MIME/size enforcement. Dependency vulnerabilities are NOT VERIFIED.
5. **Are candidate and recruiter workflows ready?** Recruiter workflows are mostly wired (route and method matching, 449 passing UI tests) but not run end-to-end and depend on email for invitations. Candidate workflows are partially ready: registration, profile, resume, jobs, applications and AI interviews exist; saved jobs and notifications are fake.
6. **Is the AI Interview module ready for real staging testing?** Closest to ready. It is suitable for an internal staging trial once the recruiter invitation email, a real R2 bucket and live Gemini/Groq keys are in place, with a live smoke test. The recording validation gaps and failed-score-as-0 behaviour should be fixed before external testers. Do not present face tracking as proctoring.
7. **Are the database and migrations safe?** The migration set is consistent and up to date locally, and DB-level maintenance leases are well designed. Risks are operational: committed dump, no pool settings, no backup/restore, and a `migrate dev`-based setup guide. Fresh-DB deploy is covered only by CI.
8. **Is the Docker/Ubuntu configuration sufficient?** No (Section 3, DEP-01).
9. **Minimum mandatory fixes:** the P0 table, plus INT-01 and STO-01 before any tester relies on invites or file persistence.
10. **Evidence required to approve staging:** a clean-VM deployment log from a fresh checkout; `/health` and restart/persistence tests; proof the dump is purged from history and credentials rotated; `git grep` showing no default credentials; green CI including frontend tests, lint, audit, image builds and a smoke test; a real email received from an invite; a cross-instance file upload/download test; a live AI interview smoke test (generate, answer, assess, record, play back) with real keys; a rate-limit spoofing test; and a cross-organisation access test across jobs, applications and reports.

---

*Limits of this audit:* the application was not started and no browser walkthrough was done; external services were not contacted; `npm audit` and lint were not run; static security review was sampled, not exhaustive. Anything marked NOT VERIFIED should be treated as unknown, not as passing.
