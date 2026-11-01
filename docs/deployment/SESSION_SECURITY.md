# Session, rate-limit and login-protection design (SEC-03 / SEC-04 / SEC-05)

## 1. Rate limiting (SEC-03)

* `RateLimiterGuard` (`backend/src/common/guards/rate-limiter.guard.ts`) is backed by Postgres
  (`rate_limit_buckets`, one row per key, atomic `INSERT .. ON CONFLICT` using DB time), so it is
  correct across multiple API instances. Expired rows are removed opportunistically (at most every 5 min per process).
* The client key is **`req.ip` only**. The guard never reads `X-Forwarded-For`; how far that header is
  trusted is decided centrally by Express `trust proxy` (`TRUST_PROXY`). If `TRUST_PROXY` is wrong
  (e.g. unset behind a reverse proxy) all clients share the proxy's IP; if set too wide, clients can spoof.
* Key = `rl:<Controller>.<handler>:<ip>[:u:<userId>]`; `perUser: true` is for authenticated routes
  (the guard must be listed after `JwtAuthGuard`).
* Failure mode: **fail-open + error log** on store errors by default; `failClosed: true` (login, register,
  refresh, invitation accept) returns 503.
* Covered: candidate login/register/refresh, org login/refresh/change-password/invitation preview+accept,
  platform login/refresh, public org applications (existing), public interview-link preview and claim,
  candidate AI interview prepare-questions / submit-answer (STT) / retry / assessment, org AI endpoints.
* 429 responses carry `Retry-After` (guard sets it; the global exception filter sets it for service-thrown 429s).

## 2. Account protection (SEC-04)

`LoginThrottleService` (`backend/src/common/security/login-throttle.service.ts`), all three portals:

| Layer | Key | Default | Effect |
|---|---|---|---|
| Per-IP flood | route guard | candidate 10/min, platform 5/min, org 30/5 min | 429 |
| Strong, per (account, IP) | submitted email + req.ip | 5 failures / 15 min | that pair gets 429 until window ends |
| Soft, per account | submitted email | 25 failures / 15 min | only IPs with **no** successful login in the last 30 days get 429 |

Why this cannot be used to lock a victim out: an attacker only fills their own (account, IP) bucket. A
distributed attacker can trip the soft limit, but IPs that previously logged in successfully to that account
("known-good" marker, 30 days) are exempt, and success clears the pair bucket. Keys use the *submitted*
identifier (hashed), existing or not, so a block never reveals whether an account exists. Store failure => 503
(fail closed).

Uniform failures: unknown email, wrong password, wrong role and deactivated user/profile return the same
`401 Invalid credentials` on candidate, org and platform logins, and each performs exactly one bcrypt compare
(dummy hash when the account is ineligible). Failed attempts still write `SecurityEvent` (platform:
`FAILED_ADMIN_LOGIN`, org: `FAILED_ORG_LOGIN`; the reason is in `details`, never in the response).
A suspended organisation is still reported after a *correct* org password (only the credential holder sees it).

Env: `LOGIN_PAIR_MAX_FAILURES`, `LOGIN_ACCOUNT_SOFT_MAX_FAILURES`, `LOGIN_THROTTLE_WINDOW_SECONDS`,
`LOGIN_KNOWN_IP_TTL_SECONDS`.

2FA for platform admins is NOT implemented (out of scope; tracked as P3 in the audit).

## 3. Sessions and refresh tokens (SEC-05)

Existing model (unchanged): access JWT + `platform_sessions` row (`tokenHash`, `revokedAt`, `expiresAt`) checked by
`JwtAuthGuard` on every request, for all three portals. Cross-portal separation (role checks) is untouched.

Added:

* `POST /api/v1/{candidate|org|platform}/auth/refresh` - authenticates by the **HttpOnly cookie
  `clyptus_refresh`** (Path = `<apiPrefix>/<portal>/auth`, so it is never sent to other routes; `Secure` in
  production; `SameSite` = `Strict` by default, `REFRESH_COOKIE_SAMESITE=lax|none`; `none` forces `Secure`).
  Login/register set the cookie; the refresh token is never in a JSON body. Logout clears it.
* Rotation: each refresh marks the presented token used, issues a new token in the same family
  (family id = session id), mints a new access JWT and re-points the session at it (the previous access JWT
  stops validating immediately). Only SHA-256 hashes are stored (`refresh_tokens`).
* Reuse detection: replaying an already-rotated token after `REFRESH_REUSE_GRACE_SECONDS` (default 10) revokes the
  whole family (session + all its refresh tokens) and records `SecurityEvent REFRESH_TOKEN_REUSE` (HIGH). Within
  the grace window (two tabs racing) the request is merely rejected. Concurrent rotation is atomic: exactly one wins.
* Lifetimes: `REFRESH_TOKEN_TTL` (default 7d, sliding) capped by `REFRESH_TOKEN_ABSOLUTE_TTL` (default 30d).
  Re-validated on refresh: user active, role matches the portal, platform-admin profile active, org member
  `ACTIVE`, organisation not suspended/archived - otherwise the family is revoked.
* Revocation: logout revokes the session + refresh family server-side; org password change and an invitation-driven
  password reset revoke every other session and refresh family of that user (workspace password change already did).
  Candidate and platform have no password change/reset endpoint today.
* The access-token TTL is `JWT_EXPIRES_IN` (default still `1d`).

## 4. Frontend session handling (shipped)

All three portals (candidate, org, platform) use one implementation, `frontend/src/lib/portal-session.ts`,
with one isolated instance per portal (`portal-sessions.ts`).

* **Access token: memory only.** Nothing secret is written to `localStorage`/`sessionStorage`. The refresh token is
  only ever the HttpOnly cookie. A non-secret *hint* (`clyptus_session_hint:<portal>`; candidate in
  localStorage, org/platform in sessionStorage unless platform "remember me") says "a session may be restorable".
* **Reload:** guards wait for the restore (`initializing`), which calls `POST <portal>/auth/refresh`. Outcomes: restored;
  `anonymous` (cookie dead -> that portal's login, no loop); `unavailable` (network/5xx/429 -> "Can't reach the server"
  with *Try again*, user is **not** logged out).
* **Expiry:** a 401 on a request that carried a token triggers one refresh (single-flight per portal per tab), then the
  original request is replayed once with the same method, body and headers (idempotency keys included). 403 never
  refreshes. Login/register/refresh/invitation endpoints never refresh. Only 401s are retried, so mutations are never
  replayed after an ambiguous network failure. A replayed request that is rejected again ends the session (no loop).
  A refresh 403 with code `CSRF_*` is treated as an outage, not a dead session.
* **Downloads/other bypasses** now use the same path: candidate `getBlob`, platform CSV export, recruiter video panel
  (`authFetch`). Credentials are only attached to our own API origin, never third-party/presigned URLs.
* **Logout:** waits for an in-flight refresh, revokes server-side (refreshing first if needed), then clears locally.
  A generation counter discards any refresh that finishes after logout, expiry or an account switch.
* **Multiple tabs:** a Web Lock (`clyptus-refresh:<portal>`) serialises refreshes; the rotated access token is handed to
  other tabs over a same-origin `BroadcastChannel` (memory only), so a second tab does not replay the cookie. Browsers
  without Web Locks fall back to the server's reuse grace window (`REFRESH_REUSE_GRACE_SECONDS`).
* **One session per portal per browser.** The cookie is shared by all tabs, so two tabs can no longer be signed in as
  *different* org (or platform) users. A sign-in/out in one tab reloads/redirects the others, and a tab whose refreshed
  token belongs to a different account reloads instead of silently switching identity. (Previously tab-scoped
  sessionStorage tokens allowed different identities per tab.)
* **One-time migration:** old token keys (`clyptus_candidate_token`, `clyptus_org_token`,
  `clyptus_platform_access_token`) are deleted on first load and never reused; if one existed the app tries one cookie
  restore, otherwise users sign in once. Unrelated preferences are untouched.
* **CSRF:** refresh endpoints reject (403, cookie untouched) a disallowed `Origin` (`CSRF_ORIGIN_REJECTED`) or a missing
  `X-Requested-With: XMLHttpRequest` (`CSRF_HEADER_REQUIRED`), on top of `SameSite=Strict` and the credentialed-CORS
  allow-list. The Origin check uses the same list as CORS, so a same-origin SPA served from the API origin must have
  that origin in `CORS_ORIGIN`.

### Access-token lifetime rollout

Recommended: `JWT_EXPIRES_IN=15m` (set in `.env.staging.backend.example`). Before relying on it in a shared staging:

1. Do a real-browser pass over each portal (login, idle past expiry, reload, logout, two tabs) over **HTTPS** on the
   real domain: SameSite/Secure/path behaviour was only tested over HTTP in automation.
2. Serve SPA and API under one registrable domain (keeps `SameSite=Strict`); otherwise see `REFRESH_COOKIE_SAMESITE`.
3. Org realtime (socket.io) authenticates at connect time only; a reconnect uses the current token, but a long-lived
   socket is not re-authenticated on rotation. Confirm this is acceptable.

Still open: the access token is readable by XSS for its (now short) lifetime, and platform 2FA is not implemented.
