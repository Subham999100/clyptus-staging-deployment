# Clyptus Job Portal — Staging Remediation Report

- **Branch:** `staging-readiness-fixes` (from `main` @ `94f7e9e`). **All changes are uncommitted.** Nothing was pushed, merged or deployed.
- **Date:** 2026-11-01
- **Baseline:** `docs/audits/STAGING_DEPLOYMENT_READINESS_AUDIT.md` (4.8/10, NOT APPROVED)
- **How this was done:** six engineers worked in parallel on disjoint areas. I then ran the integrated verification on the merged tree myself. Items marked *reported* below come from an engineer's own run and were not independently re-run. Items marked *re-verified* I ran on the merged tree.
- **No real database was modified.** The dev Postgres (`clyptus_recruitment`) was only read once (migrate status). Migration and boot tests ran on throwaway databases, all dropped.

---

## 1. Original audit score

**4.8 / 10 — NOT APPROVED** (internal 6.0, public staging 3.0)

## 2. Issues fixed

| Issue | Fix | Verification |
|---|---|---|
| SEC-12 dump in git | `clyptus_backup.sql` untracked and removed from the tree; a copy (same SHA-256) is kept **outside the repo** in `..\secure-backups\`; ignore patterns for dumps/backups/keys; `scripts/check-sensitive-files.sh` scan (also a CI job) | Scan passes on repo (re-verified); scan fails on a planted dump and bcrypt string (reported); `git ls-files` shows 0 dump files (re-verified) |
| SEC-01 / SEC-02 hardcoded admin and demo passwords | Seeds require `SEED_SUPERADMIN_EMAIL` / `SEED_SUPERADMIN_PASSWORD` (12+ chars, complexity); super-admin upsert is create-only (never updates hash, `isActive` or role); demo seeds refuse staging/production unless `ALLOW_DEMO_SEED=true` and need `ORG_SEED_PASSWORD`; no password printed; stale doc credentials removed | Unit tests prove repeated seeding keeps the hash and does not reactivate; `prisma db seed` ran in the migrate image with dummy values (reported); `grep` finds no default credential outside the audit report (re-verified) |
| SEC-03 rate limiting | Postgres-backed limiter (works across instances), keyed on `req.ip` only; covers all logins, registration, refresh, invitation accept/preview, public interview-link endpoints, AI/STT endpoints; logins fail closed | Guard spec incl. spoofed `X-Forwarded-For`; 13 real-Postgres tests (reported) |
| SEC-04 account protection | Per (account, IP) throttle plus softer per-account throttle that only blocks IPs not seen succeeding in 30 days, so one attacker cannot lock a victim out everywhere; platform login does one bcrypt compare against a dummy hash; all three portals return identical 401 for unknown user, wrong password and inactive account | Unit and real-DB tests (reported); timing was checked only by compare count, not measured |
| SEC-05 sessions (partial, see §3) | Refresh endpoints for candidate, org and platform: HttpOnly cookie, hashed rotation, reuse detection revokes the family, logout revokes server-side, password change revokes other sessions | Real-DB tests (reported); cookie flow not tested over HTTP |
| SEC-07 env validation | Boot-time validation of required variables in production/staging, naming variables only, never values; `TRUST_PROXY` must be explicit | Config specs (re-verified in full suite) |
| SEC-08 / SEC-09 | No implicit localhost CORS in production/staging; Swagger only when `ENABLE_SWAGGER=true` or non-production; Helmet replaces hand-rolled headers; explicit body limit; server timeouts | Boot test: headers present, Swagger 200 in dev (re-verified); production behaviour covered by unit tests only |
| SEC-06 upload signing secret | Dedicated `UPLOAD_SIGNING_SECRET`, no fallback, must differ from `JWT_SECRET` | Spec (re-verified in full suite) |
| SEC-HTML email escaping | `escapeHtml` / `safeUrlAttr` applied in security alerts, onboarding, team invites, offers, candidate messages | Mocked tests |
| OPS-01 / OPS-02 | `GET /api/v1/health` (liveness) and `/api/v1/health/ready` (`SELECT 1`, 2 s timeout, 503 on failure); `enableShutdownHooks`; Prisma fails fast on initial connect failure; pool settings via `DB_POOL_SIZE` / `DB_POOL_TIMEOUT` | **Re-verified:** booted compiled app, health 200, ready 200, ready **503 after the database was dropped** |
| DEP-01 deployable stack | `backend/Dockerfile` (runtime + one-shot migrate targets, non-root), `frontend/Dockerfile` (nginx-unprivileged), `docker/Caddyfile`, `docker/docker-compose.staging.yml` (private DB network, no default creds, health checks, restart policies, capped logs, named volumes), env templates, Ubuntu deployment guide | Compose config valid; all three images built; throwaway stack: migrate applied, backend healthy as non-root, `/api/v1/health*` through proxy 200, SPA served, `/socket.io` polling handshake 200 (reported); stack torn down |
| INT-01 email | Real SMTP via nodemailer; `EmailOutbox` table with idempotency keys, exponential backoff, lease-protected worker; success reported only if SMTP accepted; unconfigured SMTP returns `NOT_CONFIGURED`, never fakes success; invitation, offer, team-invite, onboarding and candidate-message flows return an `emailDelivery` status | Mocked-transport tests (re-verified in full suite). **Real mailbox delivery NOT VERIFIED** |
| STO-01 storage | Real S3/R2 provider behind the existing interface, explicit `STORAGE_PROVIDER`, local disk refused in production unless `ALLOW_LOCAL_STORAGE=true`, startup fails on bad cloud config, traversal check fixed | Mocked tests. **Live R2 NOT VERIFIED** |
| FE-01 Saved Jobs | New table, endpoints (list/save/remove, idempotent, ownership from JWT), frontend wired to the API, legacy localStorage entries uploaded once | Specs; migration applied on scratch DB. Not exercised over HTTP |
| FE-01 Notifications | New table and endpoints; created from application status change, interview scheduling, AI interview invitation and offer sent | Same as above |
| FE-02 invitation route | Service repointed to `/org/invitations/accept`; dead page redirects to the working accept page; backend tests for valid, expired, used, lost race, invalid token | Specs |
| FE-04 | Companies page no longer shows mock data on failure (real loading, empty, error with retry) | Vitest |
| FE-05/06/07/09/10/12 | 404 page for all portals; root error boundary with one-shot chunk-reload recovery; spinner fallbacks; debug `console.log` removed; dev-facing "not implemented" list removed; large images converted to WebP (about 1.8 MB → 110 KB at best) | Frontend typecheck, build, tests (re-verified) |
| AI-04 recording MIME | Exact allow-list on the base type; stored content type re-checked; file signature (WebM / MP4 / Ogg) verified at completion, mismatches deleted | Specs |
| AI-05 recording size | Upload URL now issued after recording with mandatory `expectedSizeBytes`; size and type are signed into the PUT; server re-verifies size at completion | Specs. **Whether R2 rejects a mismatched PUT was not tested against real R2**; server-side checks are the backstop |
| AI-B1 failed assessments | `overallScore` nullable; FAILED returns null (legacy FAILED+0 rows are treated as failed); never ranked; COMPLETED scores must be 0–100 | Specs |
| AI-B2 / AI-B4 | First question-generation call retries transient errors (replacement calls still degrade gracefully, which I corrected after an integration test caught it); Groq auth failures fall back to Gemini | Specs |
| CI/CD | Jobs for secret scan, backend (validate, typecheck, migrate deploy/status, drift, jest incl. real-DB suites, build), API smoke, frontend (typecheck, vitest, build), Docker builds, `npm audit` | YAML parses. **Not run on GitHub Actions** |

## 3. Partially fixed

- **SEC-05 sessions:** backend refresh, rotation and revocation are done, but **no frontend refresh handling shipped**. The access token still lasts 1 day (`JWT_EXPIRES_IN`). Do **not** lower it to 15 minutes until the three frontend clients refresh on 401, or every user is logged out each 15 minutes. Tokens remain in `localStorage` (candidate) and `sessionStorage` (org, platform). Rollout steps are in `docs/deployment/SESSION_SECURITY.md`.
- **SEC-12 dump:** removed from the current tree, **but it remains in Git history and the committed credentials/PII are still exposed** until the operator rotates credentials and purges history (see `docs/deployment/SECURITY_REMEDIATION.md`). I did not rewrite history or rotate anything.
- **SEC-10 DTO validation:** `forbidNonWhitelisted` stays off by default (frontend payloads not verified against it). `STRICT_DTO=true` enables it for trial on staging.
- **DB-01:** deployment guide documents `migrate deploy`, backup, restore and rollback, but those commands were not run on a real Ubuntu host.

## 4. Not fixed

- **A8** transcript/link key versioning: skipped on purpose (a prefix byte can't be distinguished from existing ciphertext; transcripts are deleted after assessment).
- **FE-11** `/onboarding` auth guard: wrapping it in the protected route would cause a redirect loop; the page redirects unauthenticated users itself and the backend enforces auth.
- `CompanyDetailPage` still falls back to mock company/job data (outside the stated scope).
- Recording sign/init does not check `deadlineAt` (minor).
- `video-profile` still signs uploads without a size.
- STT provider used is logged, not stored.
- MediaPipe: wasm pinned to 1.2.0, but the model file still loads from Google storage unpinned and nothing is self-hosted.
- Platform 2FA, lint (see §7), backup automation, rollback automation.
- Real-DB drift: one foreign key and three indexes on `ai_interview_answer_submissions` differ by name between migrations and schema (CI check is `continue-on-error` until a rename migration is added).

## 5. Files changed

101 tracked files modified or deleted, plus about 56 new files. By area:

- **Repo hygiene / docs:** `.gitignore`, `.gitattributes`, `scripts/check-sensitive-files.sh`, `docs/deployment/{SECURITY_REMEDIATION,SESSION_SECURITY,UBUNTU_STAGING_DEPLOYMENT}.md`, `docs/CANDIDATE_PORTAL.md`, `docs/org-portal/README.md`, `.env.example`, `backend/.env.example`; `backend/clyptus_backup.sql` removed from tracking.
- **Deployment:** `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `docker/{Caddyfile,docker-compose.staging.yml,docker-compose.yml,README.md}`, `.env.staging*.example`, both `.dockerignore`, `.github/workflows/ci.yml`.
- **Backend bootstrap/security:** `src/main.ts`, `src/config/*`, `src/health/*`, `src/database/*` (incl. `seeding/`), `prisma/seed*.ts`, `scripts/seed-*.js`, `src/common/security/*`, `src/common/guards/rate-limiter.guard*`, `src/common/filters/http-exception.filter.ts`, the three auth services/controllers, `package.json` (adds `helmet`).
- **Email/storage:** `src/integrations/email/*`, `src/integrations/storage/*`, call sites in offers, team, engagement, platform-organisation, applications.
- **Features:** `src/modules/candidate/{saved-jobs,notifications}/*`, `candidate.module.ts`, `org-events.service.ts`, applications/interviews/offers services.
- **AI interview:** `src/modules/candidate/ai-interview/*` (recording, assessment, ai, speech, controller, DTO, constants), `r2-storage.service.ts`, org campaigns service.
- **Frontend:** candidate `lib/api.ts` and `types.ts`, `AiInterviewPage.tsx`, `useFaceAttentionDetector.ts`, `routes/index.tsx`, `App.tsx`, `ErrorBoundary`, `NotFoundPage`, `PageSpinner`, portals, `auth.service.ts`, `CompaniesPage`, image imports and WebP assets, 4 new test files.

Run `git status` for the exact list. `docs/audits/STAGING_DEPLOYMENT_READINESS_AUDIT.md` is also new.

## 6. Database migrations added (5)

- `20261101090000_email_outbox`
- `20261101100000_candidate_saved_jobs_notifications`
- `20261101120000_ai_assessment_nullable_score`
- `20261101120100_ai_recording_expected_size`
- `20261101123000_auth_rate_limit_and_refresh_tokens`

**Re-verified:** all 40 migrations apply to a fresh throwaway database, `migrate status` reports up to date, `prisma validate` passes. Not applied to the dev database; the operator must run `prisma migrate deploy` there deliberately.

## 7. Security risks remaining

1. **Credentials and PII still in Git history** (dump commit `4d1e21a`); accounts in the dump not yet rotated. Blocks any exposed staging until done.
2. **1-day access tokens** held in browser storage; frontend refresh not shipped.
3. **No 2FA** for platform admins.
4. Rate-limit accuracy depends on **`TRUST_PROXY`** being set to the correct hop count. Staging compose sets it via template; verify behind the real proxy.
5. **Razorpay webhook raw-body handling was changed** (body parser moved into `main.ts`) and has **not** been tested end to end.
6. **Cookie-based refresh** (attributes, CORS credentials, browser behaviour) untested over HTTP; requires SPA and API on the same site or `SameSite=None`.
7. **`npm audit` not run** locally; CI runs it (blocking only at critical).
8. Delivery is at-least-once if SMTP times out ambiguously.
9. `forbidNonWhitelisted` off by default; `'unsafe-inline'` still in the API CSP (needed only for Swagger when enabled; verify).
10. Dev-seed candidate credentials (`Password123!`) still appear in `docs/CANDIDATE_PORTAL.md` for a dev-only account.

## 8. Test results

| Check | Result |
|---|---|
| Backend Jest (`--testPathIgnorePatterns real-concurrency real-postgres`) | **PASS, re-verified on merged tree: 91/91 suites, 1,143/1,143 tests, 0 failed, 0 skipped** (baseline was 998 passed / 7 skipped). An earlier merged run found one failure (dedup integration test); I fixed the cause and the final run is clean. |
| Backend real-DB suites (campaign workflow, answer submissions, auth-security) | **PASS, reported by their engineers** on throwaway DBs: 11/11 and 13/13. Not re-run by me. |
| Backend `tsc --noEmit` | **PASS** (re-verified) |
| Backend `nest build` | **PASS** (re-verified, no errors) |
| `prisma validate` | **PASS** (re-verified) |
| Frontend `tsc --noEmit` | **PASS** (re-verified) |
| Frontend `vite build` | **PASS** (re-verified) |
| Frontend Vitest | **PASS, re-verified: 69 files, 462 tests** (baseline 449) |
| Disposable-DB migrations | **PASS, re-verified:** 40 migrations applied, status up to date |
| Backend e2e specs (`test/*.e2e-spec.ts`) | NOT EXECUTED by me (CI job added) |
| Lint | NOT VERIFIED: eslint is not installed and there is no config (pre-existing); omitted from CI with a comment |
| `npm audit` | NOT VERIFIED locally |

## 9. Deployment verification results

- **Re-verified by me:** compiled backend booted against a fresh migrated database, started from an empty directory; `/api/v1/health` 200, `/api/v1/health/ready` 200, **503 after the DB was dropped**; unauthenticated org route 401; security headers present.
- **Reported by the infra engineer:** compose config valid; backend runtime, migrate and frontend images build; throwaway staging stack (plain HTTP, own volumes) migrated, backend healthy as non-root, health through Caddy 200, SPA and 404 behaviour correct, socket.io polling 200; seed ran in the migrate image. Stack was torn down with volumes.
- **NOT VERIFIED:** HTTPS/certificate issuance with a real domain; WebSocket upgrade (only polling handshake tested); the Ubuntu guide's backup/restore/rollback commands; the GitHub Actions workflow (never executed there); a clean-Ubuntu-VM deployment.

## 10. Required external credentials and services

Real **SMTP** account (+ SPF/DKIM), **Cloudflare R2** bucket and keys (with CORS for browser PUT/GET), **Gemini** API key, **Groq** API key, **Razorpay** keys and webhook secret, a **domain with DNS** pointing at the host (Caddy issues certificates), strong **Postgres** credentials, and generated secrets: `JWT_SECRET`, `UPLOAD_SIGNING_SECRET` (different), `AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY` (base64, 32 bytes), `ORG_SECRETS_KEY`, `SEED_SUPERADMIN_*`. Full name list: `.env.staging.example`, `.env.staging.backend.example`.

## 11. Manual actions still needed (not done by me, by design)

1. Rotate every credential and revoke every session for accounts in the committed dump; then purge the history (`git filter-repo`) and coordinate re-clones. Steps are in `docs/deployment/SECURITY_REMEDIATION.md`. Keep the off-repo copy in `..\secure-backups\` encrypted or delete it per policy.
2. Run `prisma migrate deploy` against the intended staging database.
3. Run live smoke tests with real keys: an invitation email to a real mailbox, an R2 round trip (upload, signed download, mismatched-size PUT rejection), a full AI interview (generate, answer, assess, record, play back), and a Razorpay test webhook.
4. Deploy to a real Ubuntu host with a real domain; confirm HTTPS, WebSocket upgrade, and `TRUST_PROXY` correctness (spoofed `X-Forwarded-For` must not bypass limits).
5. Ship frontend refresh handling, then lower `JWT_EXPIRES_IN`.
6. Add a rename migration for the drifted constraint names, then remove `continue-on-error` from the drift step.
7. Review and commit the branch; run the workflow on GitHub.

## 12. Updated evidence-based readiness score

| Scope | Score |
|---|---|
| **Overall** | **7.0 / 10** |
| Internal / restricted testing (private network, trusted testers) | **7.5 / 10** |
| Public / externally exposed staging | **5.5 / 10** |

Why not higher: the largest gaps are now verification gaps rather than code gaps. Email, R2, Gemini/Groq and payments have never run live; HTTPS and WebSocket upgrade were not tested; CI has never executed; and the history exposure is unresolved. Why higher than 4.8: the app can now be built and booted reproducibly from the repo, health and fail-fast behaviour are proven, the default credentials and the committed dump are out of the tree, email and storage are real implementations, rate limiting is cluster-safe, and tests grew from 998+449 to 1,143+462, all passing.

## 13. Decision

- **Public / externally exposed staging: NO-GO.** Safety gate: committed credential hashes and PII remain in Git history and unrotated, and cross-origin cookie/refresh and webhook changes are untested over HTTP.
- **Restricted internal staging (trusted testers, private network or allow-listed IPs): CONDITIONAL GO**, after manual actions 1 to 4 above, which require real credentials, a real host and operator authority.
- **Overall: CONDITIONALLY READY.**
