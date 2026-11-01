# Session Refresh Verification Report

Scope: automatic access-token refresh for the candidate, organisation and platform portals, plus HTTP-level
verification of the existing backend refresh implementation. Not a deployment-readiness assessment.

## 1. Starting point

Branch `staging-readiness-fixes`, HEAD `4082b07`, working tree clean (verified before any edit).
All work below is **uncommitted**.

## 2. Files changed

**Frontend (new)**
- `frontend/src/lib/portal-session.ts` - session core (in-memory token, single-flight refresh, Web Lock + BroadcastChannel, generation counter, identity guard, axios interceptors, `authFetch`)
- `frontend/src/lib/portal-sessions.ts` - the three isolated instances + `useSessionStatus` hook
- `frontend/src/lib/portal-session.test.ts` (58 tests), `frontend/src/lib/session-guards.test.tsx` (12 tests)

**Frontend (modified)**
- `services/api.ts` (shared org/platform client), `services/auth-session.ts`, `services/platform.service.ts` (CSV export now uses the client), `store/auth.store.ts`
- `portals/candidate/lib/api.ts` (client + `getBlob` now through the client), `lib/session.ts`, `components/ProtectedCandidateRoute.tsx`, `pages/onboarding/OnboardingPage.tsx`
- `portals/org/lib/session.ts`, `layout/OrgShell.tsx`, `pages/auth.tsx`, `lib/realtime.ts` (socket auth uses the current token on reconnect), `recruiter/RecruiterVideoProfilePanel.tsx` (raw `fetch` -> `authFetch`)
- `components/auth/PlatformProtectedRoute.tsx`
- Tests **modified** (flag for review): `portals/org/lib/multi-tab-auth.test.tsx` (rewritten: it asserted tab-scoped token storage, which no longer exists), `pages/auth/PlatformLogin.test.tsx` (one test: key `clyptus_remember_session` -> `clyptus_session_hint:platform`; the restore-from-cleared-storage step moved to `session-guards.test.tsx`; its "no password/token in storage" assertions are kept and extended to sessionStorage)

**Backend**
- New `src/common/security/refresh-csrf.guard.ts` (+ spec), applied to the three refresh endpoints (`candidate|org|platform-auth.controller.ts`)
- New `test/session-refresh-http.e2e-spec.ts`
- No change to rotation / reuse-detection / cookie code (no defect found).

**Docs/config:** `docs/deployment/SESSION_SECURITY.md` (new section 4, rollout), `.env.staging.backend.example` (`JWT_EXPIRES_IN=15m`). No real `.env` touched.

## 3. Implemented behaviour (all three portals)

| Behaviour | Candidate | Org | Platform |
|---|---|---|---|
| Client | `candidateAxios` | `apiClient` (`/org*`) | `apiClient` (other) |
| Refresh endpoint | `/candidate/auth/refresh` | `/org/auth/refresh` | `/platform/auth/refresh` |
| Token storage | memory | memory | memory |
| Restore hint (non-secret) | localStorage | sessionStorage | sessionStorage, or localStorage with "remember me" |
| Reload | restore via cookie, guard waits | same | same (store `restoreSession`) |
| Outage on restore | "Can't reach the server" + Try again | same | same |
| Dead refresh session | `/login` | `/org/login` | `/platform` |

Common rules: only a 401 on a request that carried a token refreshes; 403 never does; login/register/refresh/invitation
endpoints never refresh; one retry only (a rejected retry ends the session); request body, method and headers
(including idempotency keys) are replayed unchanged; only 401s are retried so mutations are never replayed after an
ambiguous network failure; credentials go only to our own API origin; a `CSRF_*` 403 on refresh is treated as an outage,
not a dead session; logout waits for an in-flight refresh and a late refresh can never restore a logged-out or switched
account; the org/candidate/platform instances share no state.

Downloads covered: candidate `getBlob`, platform CSV export, org `api.download` (already via the client), recruiter
video preview (`authFetch`). Not touched by design: presigned third-party uploads (`AiInterviewPage`, video upload) and
public landing `fetch` calls, which must not receive credentials.

## 4. Commands and results (this run)

| Check | Command | Result |
|---|---|---|
| Frontend unit/component tests | `npx vitest run` (frontend) | **71 files, 533 tests passed, 0 failed** |
| Frontend typecheck | `npx tsc --noEmit -p .` | pass |
| Frontend build | `npm run build` | pass (existing chunk-size warning only) |
| Backend typecheck | `npx tsc --noEmit -p tsconfig.json` | pass (re-run by me and by the backend engineer) |
| Backend build | `npx nest build` | pass (backend engineer) |
| Backend unit suite | `npx jest` | **93 suites passed, 3 skipped (real-Postgres specs without their DB env var); 1153 passed, 24 skipped, 0 failed** (backend engineer) |
| HTTP e2e | `REFRESH_HTTP_TEST_DATABASE_URL=<localhost .../clyptus_refresh_http_test> npx jest --config ./test/jest-e2e.json session-refresh-http --runInBand --forceExit` | **27 passed, 0 failed** (backend engineer) |
| Whitespace | `git diff --check` | clean |
| Sensitive files | `scripts/check-sensitive-files.sh` | passed |

The backend numbers were produced by the delegated backend engineer during this run; I did not re-run `jest` or the
e2e spec myself. The e2e spec self-skips unless the URL is localhost with a database name ending `_test`.

## 5. Evidence by type

**HTTP tests, real NestJS pipeline + real Postgres (disposable `_test` DB, synthetic users; DB created, migrated with an override for that command only, then dropped; email/SMTP/AI/payments/workers disabled; `JWT_EXPIRES_IN=3s`)** - for candidate, org and platform:
- login sets `clyptus_refresh` (HttpOnly, `SameSite=Strict`, `Path=/api/v1/<portal>/auth`, no `Secure` over HTTP); body has no `refreshToken`
- expired access token -> 401; cookie refresh -> new working token; cookie value rotates
- old-token replay after grace -> 401, family + session revoked, `REFRESH_TOKEN_REUSE` (HIGH) event written, cookie cleared
- replay inside grace window -> 401 without revoking the family
- two concurrent refreshes with one cookie -> exactly one 200
- logout revokes session (access and refresh then 401) and clears the cookie on the same path
- bad `Origin`, missing `X-Requested-With`, or neither -> 403 (`CSRF_ORIGIN_REJECTED` / `CSRF_HEADER_REQUIRED`), cookie neither rotated nor cleared
- CORS preflight: allowed origin gets ACAO + credentials; disallowed gets none
- candidate cookie cannot refresh org/platform (401, candidate session survives)
- org change-password revokes the user's *other* sessions and refresh families; the current session keeps working (matches the documented policy). Candidate and platform have no change-password endpoint.

**Mocked/in-process tests (real frontend clients and guards, fake server; not the backend)** - `portal-session.test.ts`, `session-guards.test.tsx`, for each portal where applicable: expiry -> refresh -> original request succeeds (body/idempotency header preserved, 2 requests total); 6 concurrent expired requests -> 1 refresh; refresh 401 -> only that portal cleared, expiry event fired, others untouched; 403 -> no refresh; network down / 503 / malformed / CSRF 403 on refresh -> recoverable error, session kept, later recovery; always-rejected retry -> exactly one refresh, no loop; failed login never refreshes (with or without stale session); third-party URL gets no token and no refresh; blob download recovery; refresh finishing after logout/clear does not restore; refresh from a previous account does not overwrite a new sign-in; logout waits for in-flight refresh and carries the fresh token; server logout failure still signs out locally; reload restores via cookie with no token in storage; legacy token keys deleted and unrelated preferences kept; identity-swap guard; guards for all three portals: restore without visiting login, redirect when refresh dead, outage panel + recovery, anonymous visitor redirected with no server call.

**Not run:** real-browser checks (no browser automation executed in this run); real HTTPS / `Secure` cookie behaviour; real SameSite/path enforcement by a browser; multi-instance backend; org realtime socket re-auth on rotation; any live third-party service.

## 6. Concurrency and multi-tab

- Same tab: one in-flight refresh per portal (tested with 6 simultaneous requests: 1 server call).
- Two tabs (simulated: two session instances sharing a `BroadcastChannel`, a fake Web Lock mutex and shared localStorage): tokens expiring together -> **1 server refresh**, both tabs recover, both hold the same token. The loser waits for the winner's rotation message instead of replaying the cookie. Logout/sign-in in one tab propagates to the other.
- Real Web Locks and cross-tab delivery in a real browser were **not** exercised. Browsers without Web Locks rely on the server grace window (`REFRESH_REUSE_GRACE_SECONDS`, default 10 s); reuse detection was not weakened.
- Because the cookie is shared, a browser now has **one session per portal**: two tabs can no longer be signed in as different org/platform users (previously possible with tab-scoped sessionStorage tokens). Signing in elsewhere reloads the other tabs; a refreshed token for a different account triggers a reload rather than a silent identity swap.

## 7. Remaining limitations

1. Access token is still readable by XSS during its lifetime (now short); platform 2FA not implemented.
2. HTTPS/`Secure` cookies, SameSite across a real deployment topology, and CORS beyond preflight are unverified; production `Secure` is asserted at cookie-option level only.
3. The CSRF Origin check uses the CORS allow-list; a same-origin SPA served from the API origin must have it in `CORS_ORIGIN`.
4. Org realtime socket authenticates at connect only; reconnect uses the current token, an open socket is not re-authenticated on rotation.
5. A refresh re-keys the session's single token hash (documented): requests in flight with the previous access token get one 401 and are retried by the client.
6. Existing users get a one-time re-login unless their old session cookie is still valid (legacy token keys are deleted, never reused).
7. CI/GitHub Actions, live SMTP/R2/Gemini/Groq/Razorpay and the other items in `STAGING_REMEDIATION_REPORT.md` are unchanged and still unverified. Authentication tests alone do not establish deployment readiness.

## 8. Token-lifetime rollout recommendation

Recommend `JWT_EXPIRES_IN=15m` (now set in `.env.staging.backend.example`; `backend/.env.example` and real environments untouched at `1d`). Prerequisites before relying on it: a real-browser pass per portal over HTTPS on the real domain (login, idle past expiry, reload, logout, two tabs); SPA and API under one registrable domain; decide on the realtime-socket limitation. Short lifetimes were only demonstrated in the isolated test environment (3 s).

## 9. Final git status

Uncommitted changes on `staging-readiness-fixes` (HEAD `4082b07`): 21 modified files, plus new `frontend/src/lib/` (4 files), `backend/src/common/security/refresh-csrf.guard.ts` (+ spec), `backend/test/session-refresh-http.e2e-spec.ts`, and this report. Nothing committed, pushed or deployed. The pre-existing database `clyptus_ai_http_e13c4ffd_test` was left untouched; `clyptus_refresh_http_test` was dropped.
