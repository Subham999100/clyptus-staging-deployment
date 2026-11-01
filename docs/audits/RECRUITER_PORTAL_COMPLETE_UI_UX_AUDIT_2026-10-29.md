# Clyptus Hiring — Recruiter Portal: Complete UI/UX & Frontend Architecture Audit

| | |
|---|---|
| **Audit date** | 2026-10-29 / 2026-10-30 |
| **Branch / HEAD** | `b2f3afd` (working tree clean before and after audit) |
| **Scope** | Recruiter (`RECRUITER` role) experience of the Organisation portal, mounted at `/org/*` |
| **Mode** | Strictly read-only. The only file created is this report. |
| **Audience** | Product designer + frontend architect planning the recruiter redesign (and an AI design assistant consuming the handoff section) |

**Path conventions used throughout**

- `FE/` = `frontend/src/portals/org/`
- `BE/` = `backend/src/modules/org/`
- `schema.prisma` = `backend/prisma/schema.prisma`
- `path:12-20` = source lines 12–20 at HEAD `b2f3afd`

**Evidence labels**: `VERIFIED FROM CODE` · `VERIFIED BY SAFE TEST` · `OBSERVED IN PROVIDED SCREENSHOT` · `INFERRED / NEEDS VALIDATION` · `NOT VERIFIED`. Unless a finding says otherwise, its evidence level is **VERIFIED FROM CODE**. **No browser session was run**; every responsive and visual statement is a static code reading.

---

## 1. Executive Summary

The recruiter portal is **functionally rich and mostly wired to real APIs**. Its coverage is broad: jobs with a full approval state machine, an ATS stage model with server-enforced transitions, interviews with scorecards, offers with approval and history, token-metered contact unlocks and messaging, folders, saved and recent searches, server-generated PDF/XLSX/CSV reports, tasks, notifications and an AI match. Very little is mocked on the recruiter side.

The experience problems are structural rather than cosmetic:

1. **Two design systems run inside one shell.**
   - The recruiter shell, search, profile, folders, reports and pipeline use a warm orange `recruiter.css` system (`--r-*` tokens, `r-*` classes).
   - Every other recruiter page (dashboard body, applications, jobs, interviews, offers, messages, tasks, tokens, notifications, settings) uses a Tailwind kit hard-wired to **indigo** (`FE/ui/ui.tsx:20`).
   - Tailwind's indigo scale is never remapped to the brand (`frontend/tailwind.config.ts:10-32` *extends* colours). The result is orange navigation with indigo primary buttons, focus rings, tabs, chips and avatars on most pages.
2. **The recruiter navigation was bolted on.**
   - `RecruiterNav` (`FE/recruiter/RecruiterNav.tsx`) replaces the org `Topbar`. In doing so it drops the **notifications bell, the unread badge, the token balance chip and global search** (`FE/layout/OrgShell.tsx:329-347, 450`).
   - Seven tools live in a native `<select>` that navigates on change ("More tools", `RecruiterNav.tsx:190-204`).
   - There is no mobile menu; the bar simply wraps.
3. **Token-spending and outbound-communication safety is inconsistent.**
   - The 2-token contact/resume unlock fires **without confirmation** from both search results and the profile.
   - AI (5 tokens) and video (1 token) unlocks use `window.confirm`.
   - The shared `TokenButton` confirms only above an org threshold, and only when the wallet query has loaded.
   - The bulk email composer can restore a previous server batch from `sessionStorage`.
4. **UI validation and server rules disagree in several places**, so essential actions fail:
   - bulk reject (reason optional in the UI, required on the server);
   - job "Send back" and offer "Send back" (note optional vs required);
   - bulk undo (reports success on failure);
   - "Awaiting my feedback" (client-filters a server page);
   - reschedule (needs a permission the UI does not check);
   - global talent search (silently disabled after an advanced search).
5. **The "AI-powered" search is a client-side regex** (`FE/recruiter/search-tools.ts:295-411`). The job form's "Generate by AI" calls a **route that does not exist** (`FE/pages/jobs.tsx:266`; no matching controller in `BE/money/money.controller.ts:117-158`).
6. **Error handling is the weakest cross-cutting area.**
   - `DataTable` has no error state, so failed lists render as "No … yet".
   - Most detail pages render `<PageSkeleton/>` forever on 403/404/500.
7. **The code is ready for a re-skin, but not a drop-in re-theme.**
   - Business logic is reasonably centralised: the query-key factory, the `api` wrapper, server-provided `allowedMoves`/`transitions`, and permission checks via `can()`.
   - But about 530 inline `style={{}}` objects and about 157 hex fallbacks in recruiter files, plus two monolithic search components (2,074 and 1,153 lines), mean the search/profile area needs structural work, not just CSS.

**Headline counts**

| Item | Count |
|---|---|
| Recruiter route patterns | 33 |
| Distinct pages | 29: 26 in the shell, 3 auth |
| Shared UI components | 45: 27 Tailwind kit primitives, 18 recruiter-specific shared components |
| Findings | **76**: P0 = 2, P1 = 22, P2 = 37, P3 = 15 |

**Recommended direction**: a **hybrid layout** — a collapsible left sidebar for the stable workspace plus a slim header for search, tokens, notifications and the account menu. Unify on **one token layer** shared with the candidate portal, and fix the P0/P1 workflow-safety items **before** the visual redesign, so the redesign does not have to carry broken behaviour forward.

---

## 2. Scope and Methodology

**In scope**

- Every route under `/org/*` reachable by a `RECRUITER`.
- The shared org UI kit.
- `recruiter.css`, the global tokens and the Tailwind configuration.
- Recruiter-relevant backend contracts: permissions, state machines and token costs. These were read only to determine what the UI can and cannot do.

**Out of scope**

- Candidate and platform-admin portals. They were read only for design-token comparison and to check AI-interview integration.
- Backend correctness beyond the contracts above.

**Method**

1. Discovered the router (`frontend/src/routes/index.tsx` → `FE/OrgPortal.tsx`) and the nav config (`FE/layout/nav.ts`, `FE/recruiter/RecruiterNav.tsx`).
2. Derived the recruiter's **effective permission ceiling** from `BE/common/org-permissions.ts:103-146`. Pages were judged reachable only if the recruiter can ever hold the required permission.
3. Read the pages directly and in four parallel read-only review passes:
   - dashboard / search / profile;
   - applications / pipeline / jobs;
   - interviews / offers / AI;
   - messages / tasks / folders / reports / tokens / settings.
4. Cross-checked the highest-severity claims by re-reading the cited lines: RP-001, RP-002, RP-003, RP-004, RP-006, RP-011, RP-012, RP-019, RP-021.
5. Ran **safe, non-mutating checks only** (§35):
   - `tsc --noEmit` (the config has `noEmit: true`);
   - `vitest run src/portals/org` (no snapshot tests exist, so nothing is written to the repository).

**Not done**

- No dev server and no browser.
- No API calls, database access or AI calls.
- No dependency installs.
- No file changes other than this report.

---

## 3. Repository and Frontend Architecture

| Concern | Implementation | Evidence |
|---|---|---|
| App | React 18.3 + TypeScript 5.7 (`strict: false`) + Vite 6 | `frontend/package.json`, `frontend/tsconfig.json` |
| Router | react-router-dom 6.29. `/org/*` is lazy-mounted | `frontend/src/routes/index.tsx` (`OrgPortal` lazy import, `/org/*` route) |
| Org routes | `FE/OrgPortal.tsx:146-210`. Each page is `React.lazy`, wrapped in `Guard` (permission check + page error boundary + Suspense) | `FE/OrgPortal.tsx:19-20, 94-113` |
| Role split | `DashboardRoute`, `CandidatesRoute` and `CandidateDetailRoute` swap in recruiter-specific pages when `role === 'RECRUITER'` | `FE/OrgPortal.tsx:123-136` |
| Shell | `OrgShell` renders `RecruiterNav` instead of the sidebar + `Topbar` for recruiters, and adds the `.recruiter-shell` class | `FE/layout/OrgShell.tsx:432-458` |
| Server state | TanStack Query v5 with a single key factory (`qk`) and stale times of 30 s for lists, 5–10 min for reference data | `FE/lib/queryKeys.ts:1-67` |
| HTTP | Shared axios `apiClient` (`baseURL VITE_API_URL || /api/v1`, `withCredentials`), wrapped by `api.get/page/post/patch/put/del/download` | `frontend/src/services/api.ts:12-34`; `FE/lib/api.ts:35-69` |
| Session | Bearer token in `sessionStorage['clyptus_org_token']`. `useMe()` → `GET /org/auth/me` returns user, organisation, permissions, unread count and tokens | `FE/lib/session.ts:12-55` |
| Permissions | `can(...keys)` = holds **any** of the keys. UI-only; the API enforces | `FE/lib/session.ts:50-55` |
| Realtime | socket.io `/org-realtime`; events invalidate query prefixes | `FE/lib/realtime.ts` |
| Client state | zustand, for toasts only | `FE/ui/toast.tsx` |
| Forms | react-hook-form + zod in the job, interview and offer sheets. The search forms use hand-rolled `useState` | `FE/pages/jobs.tsx:201-244`; `FE/recruiter/AdvancedSearchPage.tsx:35-45` |
| Charts | Recharts (dashboard funnel, analytics) | `FE/pages/dashboard-recruiter.tsx:248-304` |
| PDF | react-pdf 9.2.1 with the pdfjs worker | `FE/recruiter/ResumeSection.tsx:3-15` |
| Styling | Tailwind 3.4 utilities + global CSS tokens (`styles/variables.css`) + the scoped `recruiter.css` (2,210 lines) | §7 |

**Org portal size**: 26,020 lines across 58 files. The largest recruiter files:

| File | Lines |
|---|---|
| `FE/recruiter/SearchPage.tsx` | 2,074 |
| `FE/recruiter/recruiter.css` | 2,210 |
| `FE/recruiter/AdvancedSearchPage.tsx` | 1,153 |
| `FE/pages/team.tsx` | 1,136 |
| `FE/recruiter/WhatsAppCampaignSheet.tsx` | 935 |
| `FE/pages/jobs.tsx` | 835 |
| `FE/recruiter/BulkEmailSheet.tsx` | 828 |

---

## 4. Complete Recruiter Route Inventory

**Recruiter permission ceiling** (`BE/common/org-permissions.ts:103-132`): org.profile.read, jobs.read.assigned, jobs.create, jobs.update, jobs.publish, candidates.read/search/resume.view/notes.write/save, applications.read.assigned, applications.transition, ats.move, ats.bulk, interviews.read/schedule/assign_interviewer/feedback.write, offers.read/create/send, messages.use, tokens.read, analytics.self, reports.export.self, ai.use, audit.read.self, tasks.use.

**Recruiter defaults** are the ceiling **minus `jobs.publish` and `offers.send`** (`:142-146`). A recruiter can **never** hold any of these: members.read, applications.assign, applications.read.all, jobs.approve, jobs.assign, jobs.archive, offers.approve, billing.*, support.*, org.security.manage, ai.govern, messages.oversee, exports.run.

The `Reachable` column below uses these codes:
- **Y**: reachable with the default grant.
- **Y\***: reachable only if an admin grants an optional permission.
- **N**: the recruiter can never reach it.

| # | Route | Component (`FE/`) | Guard (`OrgPortal.tsx` line) | Entry point | Reachable |
|---|---|---|---|---|---|
| 1 | `/org/login` | `pages/auth.tsx` `LoginPage` | public (:149) | direct | Y |
| 2 | `/org/accept-invite` | `pages/auth.tsx` `AcceptInvitePage` | public (:150) | email link | Y |
| 3 | `/org/change-password` | `pages/auth.tsx` `ChangePasswordPage` | public; forced when `mustChangePassword` (`OrgShell.tsx:428-430`) | redirect | Y |
| 4 | `/org` | `pages/dashboard-recruiter.tsx` `DashboardPage` | none (:153, `DashboardRoute`) | "Dashboard", brand | Y |
| 5 | `/org/candidates` (form view) | `recruiter/AdvancedSearchPage.tsx` (`CandidateSearchEntry` → `AdvancedSearchPage`) | `candidates.read|search` (:193) | "Search candidates" | Y |
| 6 | `/org/candidates?results=1&…` (results view) | `recruiter/SearchPage.tsx` (picked by `CandidateSearchEntry`, `AdvancedSearchPage.tsx:21-30`) | same | form submit, history, dashboard quick search | Y |
| 7 | `/org/candidates/:id` | `recruiter/ProfilePage.tsx` | `candidates.read|search` (:194) | card/name links, global search, messages | Y |
| 8 | `/org/folders` | `recruiter/FoldersPage.tsx` | `candidates.save` (:182) | top nav "Folders" | Y |
| 9 | `/org/reports?type=usage|inventory|jobs|interviews|offers` | `recruiter/ReportsPage.tsx` | `analytics.*` (:183) | top nav "Reports" + dropdown report links | Y |
| 10 | `/org/jobs` (`?status`, `?view=approvals`, `?search`) | `pages/jobs.tsx` `JobsPage` | `jobs.read.*` (:188) | Jobs ▸ Manage jobs | Y |
| 11 | `/org/jobs/new` | `pages/jobs.tsx` `JobFormPage` | `jobs.create` (:189) | Jobs ▸ Post a job; dashboard "New job" | Y |
| 12 | `/org/jobs/:id` | `pages/jobs.tsx` `JobDetailPage` | `jobs.read.*` (:190) | jobs list row | Y |
| 13 | `/org/jobs/:id/edit` | `pages/jobs.tsx` `JobFormPage` | `jobs.update` (:191) | job detail "Edit" | Y |
| 14 | `/org/jobs/:id/pipeline` (`?stage&search&page&limit`) | `pages/pipeline.tsx` | `applications.read.*` (:192) | job detail "Open pipeline"; application back-link | Y |
| 15 | `/org/applications` (`?stage`) | `pages/applications.tsx` `ApplicationsPage` | `applications.read.*` (:195) | top nav "Applications"; KPI | Y |
| 16 | `/org/applications/:id` | `pages/applications.tsx` `ApplicationDetailPage` | same (:196) | row click; pipeline; profile applications | Y |
| 17 | `/org/interviews/new` | `recruiter/ApplicationActionPage.tsx` `ScheduleInterviewPage` | `interviews.schedule` + `applications.read.*` (:184) | Interviews ▸ Schedule | Y |
| 18 | `/org/interviews` (`?mine=true`) | `pages/interviews.tsx` `InterviewsPage` | `interviews.read` (:197) | Interviews ▸ Manage / Pending feedback | Y |
| 19 | `/org/interviews/:id` | `pages/interviews.tsx` `InterviewDetailPage` | same (:198) | row click; application detail | Y |
| 20 | `/org/offers/new` | `recruiter/ApplicationActionPage.tsx` `NewOfferPage` | `offers.create` + `applications.read.*` (:185) | Offers ▸ Create | Y |
| 21 | `/org/offers` (`?status`) | `pages/offers.tsx` `OffersPage` | `offers.read` (:199) | Offers ▸ Manage / Pending approvals | Y |
| 22 | `/org/offers/:id` | `pages/offers.tsx` `OfferDetailPage` | same (:200) | row click; application detail | Y |
| 23 | `/org/messages` (`?candidate=`) | `pages/engagement.tsx` `MessagesPage` | `messages.use|oversee` (:201) | Jobs ▸ "Message queries"; More tools; profile | Y |
| 24 | `/org/tasks` | `pages/engagement.tsx` `TasksPage` | `tasks.use` (:202) | More tools; KPI | Y |
| 25 | `/org/notifications` | `pages/engagement.tsx` `NotificationsPage` | none (:178) | **no recruiter nav entry** (deep link / alert links only) | Y |
| 26 | `/org/ai` | `pages/insights.tsx` `AiPage` | `ai.use|govern` (:203) | More tools | Y |
| 27 | `/org/analytics` | `pages/insights.tsx` `AnalyticsPage` | `analytics.*` (:167) | More tools | Y |
| 28 | `/org/audit` | `pages/insights.tsx` `AuditPage` | `audit.read.*` (:170) | More tools; dashboard "View all" | Y |
| 29 | `/org/tokens` | `pages/tokens.tsx` `TokensPage` | `tokens.read` (:164) | More tools; KPI | Y |
| 30 | `/org/credits-allocation` | `pages/tokens.tsx` `TokensPage` (alias) | `tokens.read` (:163) | none for recruiter | Y (alias) |
| 31 | `/org/organisation` | `pages/settings.tsx` `OrganisationPage` | `org.profile.read` (:173) | More tools | Y (read-only) |
| 32 | `/org/settings` | redirect → `/org/organisation` | (:174) | none | Y |
| 33 | `/org/profile` | `pages/settings.tsx` `ProfilePage` | none (:179) | avatar menu "Profile & settings" | Y |
| — | `/org/*` (unknown) | redirect → `/org` | (:206) | — | fallback |

**Declared but never reachable by a recruiter** (permission not in the ceiling): `/org/recruiters`, `/org/recruiters/:id`, `/org/roles-permissions`, `/org/members`, `/org/members/:id`, `/org/billing`, `/org/billing/:id`, `/org/support`, `/org/security` (`OrgPortal.tsx:156-166, 177, 204`).

The dashboard's "Team" button (`dashboard-recruiter.tsx:129-135`, `can('members.read')`) and its Team KPI are therefore dead for recruiters.

**Modal-only and action-only workflows** (no route of their own)

| Overlay | Where it lives |
|---|---|
| Schedule/Reschedule Interview sheet | `pages/interviews.tsx:188-365` |
| Create/Edit Offer sheet | `pages/offers.tsx:155-273` |
| Reject-with-reason dialogs (×3) | `applications.tsx:170, 447`; `pipeline.tsx:270` |
| Bulk Email composer | `recruiter/BulkEmailSheet.tsx` |
| WhatsApp campaign | `recruiter/WhatsAppCampaignSheet.tsx` |
| SMS drawer | `recruiter/SmsDrawer.tsx` |
| Comment modal | `recruiter/CommentModal.tsx` |
| Candidate Profile editor | `recruiter/ProfileEditor.tsx` |
| Add to Job | `AddToJobSheet` in `pages/candidates.tsx`, used at `ProfilePage.tsx:628-636` |
| Add to folder / Save search sheets | `SearchPage.tsx:1985-2071` |
| Reminder sheet | `ProfilePage.tsx:637-682` |
| Task sheet | `engagement.tsx:476-520` |
| Notification preferences | `engagement.tsx:318-354` |
| Job assignees sheet | `jobs.tsx:781-835` |
| AI result sheet | `jobs.tsx:771-776` |
| Token spend confirm | `ui.tsx:310-320` |

**Error, loading and fallback surfaces**

| Surface | Where |
|---|---|
| Server unreachable card | `OrgShell.tsx:406-422` |
| Session rejected → login | `OrgShell.tsx:423-426` |
| 401 anywhere → login | `OrgShell.tsx:383-390` |
| `Forbidden` empty state | `OrgPortal.tsx:60-73` |
| `PageBoundary` crash card, reset by path | `OrgPortal.tsx:76-92` |
| `PageSkeleton` Suspense fallback | `ui.tsx:175-187` |
| `QueryError` (recruiter pages only) | `recruiter/display.tsx:766-781` |

---

## 5. Complete Page and Feature Inventory

**Status key**

| Code | Meaning |
|---|---|
| **IMPL** | Implemented and wired |
| **PART** | Partially implemented |
| **STUB** | UI exists but the action is a toast, disabled or a placeholder |
| **BROKEN** | Wired to a failing contract |
| **UNVER** | Needs runtime verification |

**Priority key**: **H**igh / **M**edium / **L**ow.

### 5.1 Summary table

| Page | Route | Component | Purpose | Key features | Status | Redesign priority |
|---|---|---|---|---|---|---|
| Dashboard | `/org` | `pages/dashboard-recruiter.tsx` | Daily start page | quick search + recent/saved, server alerts, 8 KPI cards, funnel bar chart, recent activity, New job | IMPL | **H** |
| Advanced search (form) | `/org/candidates` | `recruiter/AdvancedSearchPage.tsx` | Build a candidate search | keywords + Boolean + exclude, locations, experience, notice, salary, education, employment, smart insights, additional details, JD tab, Voice tab, history aside, sticky footer | IMPL; "AI" is regex | **H** |
| Search results | `/org/candidates?results=1` | `recruiter/SearchPage.tsx` | Review and act on results | My/Global scope, sort, page size, origin tabs, filter sidebar, profile cards, bulk folder/email/WhatsApp/SMS, save search, folders library, global unlock | IMPL; Global pool PART (RP-011) | **H** |
| Candidate profile | `/org/candidates/:id` | `recruiter/ProfilePage.tsx` (+ ResumeSection, VideoPanel, ProfileEditor) | Evaluate one candidate | identity, contact (masked until unlock), facts, skills, employment, education, certifications, IT skills, desired job, applications, PDF viewer, video, notes, similar + AI rerank, add to job, reminder, copy link, favourite, edit | IMPL; Interviews/Message are links only | **H** |
| Applications list | `/org/applications` | `pages/applications.tsx` | Cross-job application queue | stage filter, assigned-to-me, search, selectable rows, bulk move/reject + undo, match %, assignee, updated | IMPL; bulk reject BROKEN (RP-004) | **H** |
| Application detail | `/org/applications/:id` | `pages/applications.tsx` | Work one application | stage move buttons (server `allowedMoves`), AI match (5 tokens), assignee, interviews, offers, stage history, notes, schedule interview, create offer | IMPL | **H** |
| Job pipeline | `/org/jobs/:id/pipeline` | `pages/pipeline.tsx` | Per-job stage table | stage count buttons, name search, page size, row move select, reject dialog; URL-synced | IMPL (table, **not Kanban**) | **H** |
| Jobs list | `/org/jobs` | `pages/jobs.tsx` | Manage jobs | status chips (All/Active/Drafts/In review/Paused/Closed/Archived), search, created date range, columns | IMPL | **H** |
| Job form | `/org/jobs/new`, `/:id/edit` | `pages/jobs.tsx` `JobFormPage` | Create/edit a job | type, expiry, notify checkbox, title, experience toggle + range, AI generate, description, required/preferred skills, location, work mode, salary | PART (hidden fields RP-009; AI BROKEN RP-003) | **H** |
| Job detail | `/org/jobs/:id` | `pages/jobs.tsx` `JobDetailPage` | Job status and actions | status actions (submit/publish/approve/send back/pause/resume/close/reopen/archive), edit, duplicate, stage counts, description, stats, assignees, AI improve/questions | IMPL | M |
| Schedule interview picker | `/org/interviews/new` | `recruiter/ApplicationActionPage.tsx` | Pick an eligible application | search, stage select (SHORTLISTED/INTERVIEW), list, opens sheet | IMPL | M |
| Interviews list | `/org/interviews` | `pages/interviews.tsx` | Manage interviews | tabs Upcoming / Awaiting my feedback / Past / All, table | IMPL; feedback tab PART (RP-019) | **H** |
| Interview detail | `/org/interviews/:id` | `pages/interviews.tsx` | Run an interview | details, panel, join link, mark done / reschedule / no-show / cancel, scorecard form, feedback list | IMPL | M |
| New offer picker | `/org/offers/new` | `recruiter/ApplicationActionPage.tsx` | Pick an eligible application | stage select (INTERVIEW/OFFER) | IMPL | M |
| Offers list | `/org/offers` | `pages/offers.tsx` | Manage offers | status chips (no Expired/Withdrawn), table | IMPL | M |
| Offer detail | `/org/offers/:id` | `pages/offers.tsx` | Approve, send, record response | stats, actions by status and permission, self-approval guard banner, history timeline, edit draft | IMPL; send-back BROKEN with empty note (RP-006) | M |
| Messages | `/org/messages` | `pages/engagement.tsx` | Candidate conversations | conversation list (infinite + 10 s poll), thread, composer with "Start · 2 tokens" / "Send · Free", confirm | IMPL | **H** |
| Tasks | `/org/tasks` | `pages/engagement.tsx` | Personal tasks | mine/created, open/done, toggle + undo, delete, create sheet | IMPL (no edit) | M |
| Notifications | `/org/notifications` | `pages/engagement.tsx` | Inbox | all/unread, mark read on click, mark all read, preferences sheet | IMPL; unreachable from nav | M |
| Folders | `/org/folders` | `recruiter/FoldersPage.tsx` | Shortlists | create, client filter, cards, open (→ search `folderId`), delete with confirm | PART (no rename, no in-page members) | M |
| Reports | `/org/reports` | `recruiter/ReportsPage.tsx` | Recruiter reports | 5 report tabs (permission-gated), date range (IST), feature filter, summary cards, table, PDF/XLSX/CSV export | IMPL | M |
| Analytics | `/org/analytics` | `pages/insights.tsx` | Own performance | 30/90/365 chips, one-person bar chart + table, job table | IMPL; low value, overlaps Reports | L |
| AI tools | `/org/ai` | `pages/insights.tsx` | AI usage | enabled state, where each tool is, per-feature usage, runs table | IMPL (informational) | L |
| Audit log | `/org/audit` | `pages/insights.tsx` | Own actions | action filter, table, JSON metadata sheet | IMPL; low value | L |
| Tokens | `/org/tokens` | `pages/tokens.tsx` | Balance and ledger | KPIs (allocation), price list, "My activity" ledger | IMPL | M |
| Organisation | `/org/organisation` | `pages/settings.tsx` | View org settings | disabled profile form, disabled workflow toggles | IMPL (read-only) | L |
| My profile | `/org/profile` | `pages/settings.tsx` | Account | name, title, timezone, password change | IMPL | L |
| Login / accept invite / change password | `/org/login` … | `pages/auth.tsx` | Auth | — | IMPL | L (shared with admin roles) |

### 5.2 Per-page detail (the 21 inventory attributes, condensed)

Layout for every in-shell page: `OrgShell` → `RecruiterNav` → `<main class="flex-1 overflow-y-auto">` → `div.mx-auto.max-w-7xl.px-4.py-6` (`OrgShell.tsx:451-454`). `.recruiter-shell main > div` widens this to **1440 px** (`recruiter.css:603-605`). Access is per §4.

**Dashboard** (`/org`)
- **Sections**:
  - Header "Welcome back, {firstName}" (`:116`).
  - `DashboardSearch`: quick search (keywords, location, min experience) + "Advanced search" + `SearchHistory` (`AdvancedSearchPage.tsx:1092-1152`).
  - Alerts list (`:141-156`).
  - KPI grid (`:158-245`).
  - Funnel (`:248-304`).
  - Recent activity (`:305-336`).
- **Primary action**: New job (`jobs.create`). **Secondary**: Advanced search, alert links, KPI links, "View all" activity.
- **API**: `GET /org/dashboard` (`:82-86`). `SearchHistory` → recent/saved searches.
- **States**: loading `PageSkeleton` (`:102`); error `EmptyState` + Retry (`:88-101`); funnel empty when `applicationsTotal===0` (`:256-260`); activity empty (`:334`).
- **Responsive**: KPI grid uses Tailwind breakpoints. The `.r-dashboard-search` grid is defined twice with conflicting columns (`recruiter.css:1233-1238` vs `2172-2177`).

**Advanced search form** (`/org/candidates`)
- **Sections**: header + non-interactive "India ▾" (`:342-348`); tabs Form / JD / Voice (`:357-388`); JD tab (`:400-441`); review card (`:443-553`); form fields (`:557-1013`); history aside (`:1017-1021`); fixed footer with activity filters, Clear all, Search (`:1023-1088`).
- **API**: none, except history. Submit navigates via `searchUrl()` (`search-tools.ts:213-215`).
- **Validation**: client ranges and degree details (`:309-335`), shown in an inline `role="alert"` (`:1067`).
- **Responsive**: the inline `gridTemplateColumns:'1fr 340px'` (`:350`) defeats the media queries (RP-021).

**Search results** (`/org/candidates?results=1`)
- **API**:
  - `GET /org/recruiter/candidates` (My pool, `:427-432`)
  - `POST /org/recruiter/global-search` (Global, `:434-452`)
  - `GET /org/recruiter/search-suggestions` (`:453`)
  - `POST /org/recruiter/global-candidates/:userId/unlock` (**tokens**, `:455-471`)
  - `POST /org/recruiter/recent-searches` (`:472-494`)
  - folders GET/POST/DELETE, `/folders/:id/candidates`, `/folders/:id/remove` (`:495-549`)
  - saved searches GET/POST/DELETE (`:500-574`)
- **Filters**: about 25 groups in the sidebar (`:937-1475`). Two are disabled placeholders, "SMS tracking not available" and "Verification not tracked" (`:1444-1447, 1467-1470`).
- **Bulk bar**: select page, Add to folder, Email, WhatsApp, SMS, Remove from folder, Save search (`:1675-1770`). Selection is capped at 1,000 and cleared on filter change (`:306-314, 675-682`).
- **States**: QueryError, loading and empty for both scopes. Global may spin forever (RP-011).
- **Responsive**: the filter column stays 200–240 px down to 641 px; the "Filters" toggle appears only at ≤640 px (`recruiter.css:233-237, 645-648, 663, 702-715`). Cards collapse at ≤960 px (`:2100-2121`).

**Candidate profile** (`/org/candidates/:id`)
- **Toolbar**: Add to job, Set reminder, Copy link, "Message candidate · 2 tokens to start" (a link), Interviews (an unscoped link), Favourite (`:229-272`).
- **Identity card**: contact only after unlock; unlock CTA only if `hasResume` (`:275-377`, RP-012).
- **Body**: summary, skills, employment/education/certification timelines, IT skills table, desired job, applications, resume viewer (`:378-485`).
- **Sidebar**: video panel, notes, similar profiles (Skills match / Also viewed, job picker, AI rerank, 5 tokens with `window.confirm`) (`:487-623`).
- **API**: `GET /org/recruiter/candidates/:id`; `GET /candidates/:id/similar`; `POST …/ai-similar` (tokens); `POST /candidates/:id/viewed`; `POST /org/candidates/:id/notes`; `POST /org/tasks`; unlock (tokens); `PATCH …/profile` (`:86-197`; `ProfileEditor.tsx:44-94`).
- **Global-pool candidates** (`hasOrgBridge=false`): almost every action is hidden except unlock (`:219`).
- **States**: QueryError (`:205-210`); plain-text loading (`:211-216`).
- **Responsive**: grid `1fr 340px` → `1fr 300px` at ≤1200 px → one column at ≤980 px (`recruiter.css:410-414, 642-660, 697-700`). This is good.

**Applications list / detail** and **Pipeline**: see §12.
**Jobs list / form / detail**: see §13.
**Interviews**: see §14. **Offers**: see §16. **Messages**: see §17. **Folders, Tasks, Notifications**: see §18. **Reports, Analytics, AI, Audit, Tokens**: see §19. **Organisation, Profile**: see §20.

---

## 6. Navigation and Information Architecture

### 6.1 Current recruiter navigation (VERIFIED FROM CODE)

Source: `FE/recruiter/RecruiterNav.tsx`.

```
[Clyptus Hiring (Fraunces wordmark)]  Dashboard  Jobs▾  Search candidates  Applications  Interviews▾  Offers▾  Folders  Reports  [More tools ▾ <select>]  ……  (avatar) Hello, {first}▾
   Jobs▾       : Post a job · Manage jobs · Message queries(→/org/messages) · Job posting report(→/org/reports?type=jobs)
   Interviews▾ : Schedule interview · Manage interviews · Pending feedback(→?mine=true) · Interview report
   Offers▾     : Create offer · Manage offers · Pending approvals(→?status=PENDING_APPROVAL) · Offer report
   More tools  : every NAV item not in the primary set, permission-filtered → for a recruiter:
                 Messages · Tasks · Tokens · Analytics · AI tools · Audit log · Organisation
   Avatar▾     : name/email · Profile & settings · Sign out
```

Evidence:
- Primary set: `RecruiterNav.tsx:75-84`.
- Dropdowns: `:96-186`.
- More tools: `:85-87, 189-204`; NAV source `FE/layout/nav.ts:110-160`.
- Avatar menu: `:206-243`.
- Matches the screenshot (OBSERVED IN PROVIDED SCREENSHOT).

**Not present for recruiters** (present in the admin `Topbar`, `OrgShell.tsx:253-370`):
- global search (Ctrl/⌘K) across candidates and jobs;
- token balance chip;
- notifications bell with unread badge;
- the `aria-haspopup` user menu.

### 6.2 Answers to the IA questions

| # | Question | Finding |
|---|---|---|
| 1 | Is primary nav overcrowded? | **Yes.** 8 top-level items + 3 dropdowns + a select + an avatar, using `flex-wrap` (`recruiter.css:606-614`). Gap is 22 px, then 14 px at ≤980 px. At typical laptop widths (1280–1366 px) wrapping to two rows is likely. *INFERRED / NEEDS VALIDATION* (no browser run). |
| 2 | Are frequent pages hard to reach? | **Yes.** Messages and Tasks (daily tools) sit in a native select. Notifications has **no entry** at all. Global quick search is missing from the shell (it exists only as a dashboard widget). |
| 3 | Are related functions separated? | Reports live in three places: each dropdown's "… report", top-level Reports, and Analytics in More tools. Analytics and Reports overlap (`insights.tsx:68-131` vs `ReportsPage.tsx`). Folders (a candidate concept) is separate from Search. Saved searches appear in both the dashboard and search. |
| 4 | Are important actions hidden in dropdowns? | Post a job, Schedule interview and Create offer are dropdown-only. They are also reachable contextually from job and application detail. |
| 5 | Does More tools contain essential functionality? | Yes: Messages and Tasks. Organisation, Audit log, AI tools and Analytics are low-value for recruiters (read-only or informational). |
| 6 | Are there duplicated entries? | Messages appears as **"Message queries"** under Jobs (`:105-109`) **and** in More tools. Reports appears as top-level plus three dropdown links. |
| 7 | Are labels consistent? | No. "Search candidates" vs route `candidates`; "Message queries" vs page "Messages"; "Manage jobs" vs page "Jobs"; "Pending approvals" (offers) vs chip "Awaiting approval"; "Declined" chip vs status `REJECTED`. |
| 8 | Are navigation states correct? | Dropdown "active" matches only an exact pathname (and query) (`:39-49`). `/org/jobs/:id`, `/org/jobs/new`, `/org/interviews/:id` and `/org/offers/:id` light up **nothing**. More tools never reflects the current page (`value=""`, `:191`). Avatar menu: no `aria-haspopup/expanded`; closes only on `mouseleave` (`:218`). |
| 9 | Are deep links reliable? | Mixed. The pipeline, search results and reports `type`/`page` are URL-driven. Applications, Jobs (beyond initial `?status`), Interviews tab, Search scope (My/Global) and Offers search are local state, so they are lost on refresh or back (RP-030, RP-032). The `/org/candidates` entry chooses form vs results from URL heuristics; `mode=form` is never generated (`AdvancedSearchPage.tsx:21-30`). |
| 10 | Routes without clear return paths? | The profile back-link keeps only `?search` and loses every other filter (`ProfilePage.tsx:222-228`). The interview/offer pickers have no breadcrumb. Notifications can only be reached by deep link. Detail pages show a permanent skeleton on error, with no way back except the nav (RP-010). |
| — | Breadcrumbs | None. `PageHeader` supports one `back` link (`ui.tsx:139-154`). |
| — | Page titles | `document.title` = "{org} · Clyptus Hiring" for every page (`OrgShell.tsx:395-401`). No per-page titles, which hurts multi-tab recruiters. |
| — | Mobile nav | No hamburger or drawer for recruiters. The bar wraps; the brand goes full width and the select full width at ≤640 px (`recruiter.css:754-764`). The admin drawer (`OrgShell.tsx:438-448`) is not used. |
| — | Keyboard | Dropdowns: Escape returns focus to the trigger (`:28-34`); there is no arrow-key menu navigation and no `role="menu"`. More tools `<select onChange>` navigates as soon as the user arrows through options in some browsers (RP-026). |

### 6.3 Future IA: layout model trade-offs (for *this* portal)

| Model | Fit for Clyptus recruiter | Trade-offs |
|---|---|---|
| Top nav only (current) | Poor | It already overflows with 8 items + 3 dropdowns + 7 extra tools. Adding Notifications, Tokens and Search makes it worse. Little room for counts or badges. It does keep maximum horizontal width for search results and tables. |
| Left sidebar only | Good | Holds 10–14 destinations with section labels, icons and counts. The existing `NAV` config and the admin `Sidebar` (`OrgShell.tsx:20-82`) already render this pattern. It costs 220–240 px of width, which matters on the search results page (already 3 columns). |
| **Hybrid: collapsible sidebar + slim header (recommended)** | **Best** | The sidebar holds the stable workspace (with collapse to a 64 px icon rail). The header holds the global candidate search (re-use `Topbar` search), token balance, notifications bell, quick "Create" menu (Job / Interview / Offer / Task) and the account menu. The icon rail gives search results their width back. The pattern is already half-built (`Sidebar` + `Topbar`), and admin and recruiter roles converge on one shell, which lowers maintenance. |

Recommended hierarchy (see §29 for the detailed version):
- **Home**
- **Talent**: Search, Folders, Saved searches
- **Hiring**: Jobs, Applications, Interviews, Offers
- **Inbox**: Messages, Notifications, Tasks
- **Insights**: Reports (with Analytics merged in), Tokens
- **Account / footer**: AI usage, Audit, Organisation, Profile

---

## 7. Current Design System

### 7.1 Token sources (three layers, partly conflicting)

| Layer | File | Content |
|---|---|---|
| Global tokens | `frontend/src/styles/variables.css:1-31` | `--color-primary #E8630A` (:2), `--color-primary-hover #cf5400` (:3), `--color-accent-soft rgba(232,99,10,.12)` (:5), `--color-background #FAF7F2` (:6), `--color-surface #FFFDF9` (:7), `--color-surface-alt #F2E9E0` (:8), `--color-surface-strong #F7E7D9` (:9), `--color-text #171614` (:10), `--color-text-secondary #62564E` (:11), `--color-border #E5D9CF` (:12), `--color-border-strong #D7C7B8` (:13), `--color-success #1d7d4d` (:14), `--color-error #b63a2d` (:15), `--color-action #bc4b00` "accessible action shade" (:18), `--color-warning #855517` (:23), `--font-sans Inter…` (:26), `--radius-card 16px` (:29) |
| Tailwind | `frontend/tailwind.config.ts:5-32` | **Screens** `sm 641`, `md 981`, `lg 1200`, `xl 1440` (non-standard, :5). **Radius override** `lg = xl = 2xl = 16px` (:8), so every `rounded-lg` button and input in the kit is 16 px. Semantic colours `brand`, `surface`, `ink`, `muted`, `line`, `action`… mapped to CSS vars (:10-31). These are **extended**, not replacing defaults, so `indigo-*` and `slate-*` keep Tailwind's palette |
| Org kit | `FE/ui/ui.tsx` | Hard-coded **indigo** primary `bg-indigo-600` (:20), focus ring `ring-indigo-500` (:43), input focus `border-indigo-500 ring-indigo-100` (:59), tabs `border-indigo-600` (:427), chips `bg-indigo-600` (:466), avatar `bg-indigo-100` (:490), slate neutrals throughout. 82 `indigo-` usages across 19 org files |
| Recruiter scope | `FE/recruiter/recruiter.css:7-24` | `--r-bg/surface/border/text/muted/primary` aliasing the global vars with hex fallbacks. Forces Inter on **every** descendant with `!important` (:15, 20-24). Base 14 px / 1.5 |
| Org portal | `FE/org.css:1-34` | `.org-portal` bg `#f8fafc`, text `#1e293b` (slate), scrollbars, print rules. Overridden for recruiters by `.recruiter-shell { background: var(--color-background) !important }` (`recruiter.css:593-595`) |
| Fonts | `frontend/src/styles/globals.css:1`; `recruiter.css:1-4` | Google Fonts **DM Sans + Fraunces** are loaded globally; **Inter** is loaded via @fontsource in recruiter.css. The brand wordmark uses **Fraunces 600 20px** (`recruiter.css:633-639`). DM Sans is used only in two global rules (`globals.css:846, 864`). Two font CDNs plus a local font add load weight |

### 7.2 Current component styling inventory

| Element | Recruiter CSS version | Tailwind kit version | Consistent? |
|---|---|---|---|
| Primary button | `.r-button.r-primary`: bg `#cf5400`, hover hard-coded `#a94300`, radius 16 px, padding 10×16, 14 px/500 (`recruiter.css:91-116`) | `Button` primary: `bg-indigo-600`, h-9 (36 px), 16 px radius via override (`ui.tsx:20, 43-44`) | **No**: orange vs indigo |
| Secondary button | `.r-button` surface + border (`:91-108`) | white + `border-slate-200` (`ui.tsx:21`) | Near (different neutrals) |
| Link button | `.r-link` `#cf5400` 13 px/600 (`:122-136`) | Tailwind `text-indigo-600` links (`ui.tsx:144`) | No |
| Input | radius 10 px, border `#e5d9cf`, padding 8×10 (`:146-161`) | radius 16 px, border slate-200, h-9 (`ui.tsx:58-59`) | No (radius, colour) |
| Focus | outline 2 px `#cf5400`, offset 3 (`:171-177`) | `ring-2 ring-indigo-500` / `ring-indigo-100` (`ui.tsx:43, 59`) | No |
| Card | `.r-card`: padding 18×22, radius 12, border warm (`:197-204`) | `Card`: `rounded-xl` = 16, slate border, `shadow-sm` (`ui.tsx:119-125`) | No (radius 12 vs 16, shadow) |
| Status badge | inline hex chips in SearchPage/display (`SearchPage.tsx:89-127`) | `StatusBadge` with central `STATUS_TONE` map, 11 px pill (`ui.tsx:217-273`) | Kit version is good; recruiter pages bypass it |
| Tabs | `.r-tabs` underline primary (`recruiter.css:438-455`); several custom tab bars without ARIA | `Tabs` with role/aria-selected (`ui.tsx:416-436`) | No |
| Modal/Sheet | `CommentModal` custom (`CommentModal.tsx:109-113`) | `Sheet`, `Modal`, `ConfirmDialog` (`ui.tsx:336-412`); plus `window.confirm` in three places | No |
| Table | `.r-table-scroll` tables (pipeline, IT skills) | `DataTable` (`ui/DataTable.tsx`) | No |
| Headings | h1 `clamp(24px,2.5vw,28px)`, h2 18, h3 15 (`recruiter.css:32-41`) | `PageHeader` h1 `text-xl` (20 px); CardHeader h3 14 px (`ui.tsx:131, 148`) | No (24–28 vs 20 px page titles) |
| Charts | — | Recharts with inline hex colours (`dashboard-recruiter.tsx:70-78, 274-289`; `insights.tsx:89-97`) | Not tokenised |
| Icons | lucide-react everywhere | lucide-react | Yes |
| Motion | `.r-candidate` hover transform with reduced-motion guard (`recruiter.css:769-776`); VoiceSearch animated gradient inline (`VoiceSearch.tsx:189-211`) | `transition-colors`, `animate-pulse` | Partial |

### 7.3 Audit answers

| # | Question | Answer |
|---|---|---|
| 1 | Tokens centralised? | Partly. Global CSS vars exist and are good. But the org kit ignores them (indigo/slate), and recruiter components inline about 157 hex fallbacks plus raw hex values (`#c026d3`, `#b42318`, `#10b981`, `#6366f1`…). |
| 2 | Styles duplicated? | Yes. `.r-dashboard-search` and `.r-search-history .r-tabs button` are each defined twice with conflicting values (`recruiter.css:1196/2169, 1233/2172`). The search review card is duplicated across two components. |
| 3 | Hard-coded values excessive? | Yes. `style={{` counts: AdvancedSearchPage 119, WhatsAppCampaignSheet 105, BulkEmailSheet 99, SearchPage 88, CommentModal 29, SmsDrawer 25, EducationFilters 24, VoiceSearch 21, LanguageSelector 13, RecruiterNav 3. |
| 4 | Recruiter styles isolated? | Scoped by class (`.recruiter-workspace`, `.recruiter-shell`), but with `!important` overrides (9) and broad descendant selectors (`.recruiter-workspace *`, `.recruiter-workspace input:not([type=checkbox])`, `recruiter.css:20-24, 146-161`). These restyle any Tailwind kit control placed inside them. |
| 5 | Conflicting styles? | Yes. The Tailwind radius override (16 px) conflicts with recruiter inputs (10 px) and cards (12 px). `org.css` slate background is overridden by `!important`. The two `.r-dashboard-search` grids conflict. |
| 6 | Overly broad selectors? | `.recruiter-workspace *` sets the font with `!important`; the input/select/textarea element selectors under `.recruiter-workspace`. |
| 7 | Components reusable? | The kit primitives are clean and small. The recruiter "components" are mostly CSS classes plus inline styles inside page files. |
| 8 | Visual consistency? | **No.** Three palettes: recruiter warm orange, kit indigo/slate, and video-panel hex (`#C2410C`, `#E8DFD4`…, `RecruiterVideoProfilePanel.tsx:362-386`). The candidate portal adds two more oranges (`#F97316` at `portals/candidate/candidate.css:17`; `#FF5314` at `:34`). |
| 9 | Accessible states defined? | Focus-visible exists in both systems. Disabled is opacity only. No error-state token. Possible contrast risk with white on `#cf5400` (RP-061). |
| 10 | Redesign without rewriting business logic? | **Mostly yes** for the kit-based pages: logic sits in hooks/mutations and permission checks, and swapping `ui.tsx` styles re-skins about 15 pages at once. **Search/profile/messaging sheets need structural extraction first**: logic and inline styles are interleaved in 800–2,000-line files. |

---

## 8. Shared Component Architecture

### 8.1 Inventory and classification

**Classification key**

| Code | Meaning |
|---|---|
| R1 | Reusable as-is |
| R2 | Reusable after styling changes |
| S | Needs structural redesign |
| BL | Strongly coupled to business logic |
| OB | Potentially obsolete |

**Org kit primitives (27)**

| Component | Location | Class | Notes |
|---|---|---|---|
| `cn` | `ui.tsx:14` | R1 | utility (not counted) |
| `Button` (5 variants, 2 sizes, loading, icon) | `:18-54` | R2 | swap indigo for the brand token |
| `Input` (password toggle) | `:61-87` | R2 | toggle has `tabIndex=-1` and title only (`:73-81`) |
| `Textarea` | `:89-94` | R2 | |
| `Select` | `:96-105` | R2 | native |
| `Field` | `:107-115` | S | error text not linked via `aria-describedby` |
| `Card`, `CardHeader` | `:119-137` | R2 | |
| `PageHeader` (back link) | `:139-154` | R2 | add breadcrumbs |
| `EmptyState` | `:156-169` | R2 | |
| `Skeleton`, `PageSkeleton` | `:171-187` | R2 | |
| `KpiCard` (link, tone) | `:189-213` | R2 | |
| `Badge`, `StatusBadge` + `STATUS_TONE` | `:217-273` | R1/R2 | keep the single status colour map |
| `TokenCostBadge` | `:275-282` | R2 | |
| `TokenButton` | `:288-323` | **BL** | cost/confirm logic; fix RP-023 |
| `Sheet`, `Modal`, `ConfirmDialog` | `:336-412` | **S** | no focus trap, no labelledby (RP-022) |
| `Tabs` | `:416-436` | R2 | add arrow keys |
| `Pagination` | `:438-455` | R2 | |
| `FilterChips` | `:457-474` | R2 | add `aria-pressed` |
| `PermissionGate` | `:477-481` | R1 | |
| `Avatar` | `:483-491` | R2 | |
| `Stat` | `:493-500` | R2 | |
| `DataTable` | `ui/DataTable.tsx` | **S** | needs error state, sorting, sticky header, keyboard-accessible mobile cards, mobile selection, density option |
| `Toaster` / `toast` (undo actions) | `ui/toast.tsx` | R2 | `role=status` live region present (`:47`) |

**Recruiter shared components (18)**

| Component | Location | Class | Notes |
|---|---|---|---|
| `RecruiterNav`, `NavDropdown` | `recruiter/RecruiterNav.tsx` | S / OB | replace with the hybrid shell |
| `DashboardSearch` | `AdvancedSearchPage.tsx:1092-1152` | R2 | |
| `SearchHistory` | `recruiter/SearchHistory.tsx` | R2 | |
| `VoiceSearch` | `recruiter/VoiceSearch.tsx` | S | inline styles; unlabeled textarea |
| `EducationFilters` | `recruiter/EducationFilters.tsx` | S | three near-identical handlers; fixed datalist ids |
| `LanguageSelector` | `recruiter/LanguageSelector.tsx` | S | not an accessible combobox |
| `ProfileCard`, `CompactProfileCard` | `recruiter/display.tsx:192-765` | S + BL | stubs: phone/verification (RP-013) |
| `FavouriteButton` (save/unsave) | `display.tsx:158-190` | R2 | |
| `QueryError` | `display.tsx:766-781` | R1 | promote to the kit |
| `ResumeSection` (react-pdf) | `recruiter/ResumeSection.tsx` | BL | unlock + preview; keep the behaviour |
| `RecruiterVideoProfilePanel` | `recruiter/RecruiterVideoProfilePanel.tsx` | S + BL | raw fetch; token unlock |
| `CommentModal` | `recruiter/CommentModal.tsx` | S | |
| `ProfileEditor` | `recruiter/ProfileEditor.tsx` | BL | field whitelist |
| `BulkEmailSheet` | `recruiter/BulkEmailSheet.tsx` | S + BL | RP-002 |
| `WhatsAppCampaignSheet` | `recruiter/WhatsAppCampaignSheet.tsx` | S + BL | |
| `SmsDrawer` | `recruiter/SmsDrawer.tsx` | S + BL | |

**Page-level composites (logic plus UI)**

| Component | Location | Class |
|---|---|---|
| `AdvancedSearchPage` | 1,153 lines | S |
| `SearchPage` | 2,074 lines | S + BL |
| `ProfilePage` | 685 lines | BL |
| `ApplicationActionPage` | — | R2 |
| `JobFormPage`, `JobDetailPage` | `jobs.tsx` | BL |
| `ScheduleInterviewSheet` | `interviews.tsx` | BL |
| `CreateOfferSheet` | `offers.tsx` | BL |
| `PipelinePage` | — | R2 (well-structured, accessible table) |

**Admin-only, re-usable for recruiters**: `Sidebar`, `Topbar` and the global search in `OrgShell.tsx:20-372` (R2 → the basis of the hybrid shell).

**Potentially obsolete**: `AdvancedSearchPage`'s duplicated review card and JD tab (if merged with SearchPage); the write-only `sessionStorage` recent list (`SearchPage.tsx:292, 410-424, 651-665`); `pages/candidates.tsx` `CandidatesPage`/`CandidateDetailPage` for recruiters (only the admin roles use them; `AddToJobSheet` is shared).

### 8.2 Duplicated patterns

| Pattern | Where it is duplicated |
|---|---|
| Reject-with-reason dialog | 3 implementations (`applications.tsx:170, 447`; `pipeline.tsx:270`) |
| Stage-move mutation | 2 implementations with different invalidation (`applications.tsx:229-246`; `pipeline.tsx:56-78`) |
| Search extract/review UI | 2 copies (`AdvancedSearchPage.tsx:443-553` vs `SearchPage.tsx:813-923`) |
| Folder creation UI | 5 places (search library, add sheet, email, WhatsApp, SMS) |
| Confirm mechanisms | 3 (`ConfirmDialog`, `window.confirm`, none) |
| Error UIs | 3 (`QueryError`, `EmptyState`, none) |
| Tab implementations | 4 (kit `Tabs`, `.r-tabs`, ReportsPage buttons, SearchPage buttons) |

---

## 9. Recruiter Dashboard Findings

**Composition** (`FE/pages/dashboard-recruiter.tsx`):
- A single `GET /org/dashboard` (`:82-86`) with no mutations.
- Server-side alerts (`BE/workspace/insights.service.ts`; e.g. the pending-feedback alert links to `/org/interviews?mine=true`, `:119`).

**KPI calculations**

| KPI | Calculation | Problem |
|---|---|---|
| My active jobs | client-side `PUBLISHED + PAUSED` (`:104`) | **Paused jobs are counted as active** |
| Applications | `applicationsTotal`; hint = SHORTLISTED count (`:109-110`) | Unfiltered link to `/org/applications` |
| Interviews (7 days) | `interviews.upcoming` | The 7-day window is asserted only by the label (`:180`). NEEDS VALIDATION against the server |
| Hires | `hires`; hint = open offers | Duplicates the "Offers in progress" KPI |
| Offers in progress | client-side `PENDING_APPROVAL + APPROVED + SENT` (`:105-108`) | Shown twice |
| Open tasks | `openTasks` | — |
| Tokens | `myAllocation.remaining` or `balance` | Up to 30 s stale after unlocks; unlocks don't invalidate `qk.dashboard` |
| Team | — | Never visible to recruiters (needs `members.read`) |

**Funnel** (`:248-304`):
- Recharts horizontal bars.
- Colours by **array index** (`FUNNEL_COLORS`, `:70-78`), so red can land on a positive stage.
- No conversion percentages, no drop-off, bars not clickable.
- Fixed 90 px label axis (`:282`).
- No text alternative.
- Whether it counts the recruiter's scope or the whole org: **NEEDS VALIDATION** (server).

**Recent activity** (`:305-336`):
- Actor + `label(action)` + relative time.
- Rows are not linked to their entity (`entityType` is fetched but unused).
- "View all" → audit page (raw JSON).

**Answers**

| # | Question | Answer |
|---|---|---|
| 1 | Useful? | Alerts (pending feedback, approvals…), upcoming interviews, open tasks, quick search, applications needing action. |
| 2 | Redundant? | Offers in progress (shown twice), the Hires hint, Team KPI (dead for recruiters), the "Recent activity" audit stream. |
| 3 | Duplicated elsewhere? | Saved/recent searches (also in Search); token balance (should be in the header); the funnel (Reports/Analytics). |
| 4 | Above the fold? | Alerts/"Needs action" queue first; today's interviews; then a compact quick search. Today the 2-column search widget pushes the alerts down (`:140-156`), contradicting the subtitle "what needs your attention today" (`:119`). |
| 5 | KPI labels understandable? | Mostly. "My active jobs" is misleading (it includes paused); "Interviews (7 days)" is unverified. |
| 6 | Metrics clickable? | Yes, every KPI links (`KpiCard to=`), but **none carry filters**. |
| 7 | Do actions lead to relevant workflows? | Partly. The links land on unfiltered lists. |
| 8 | Funnel meaningful/accurate? | Shows counts only, coloured by index. Low decision value. |
| 9 | Urgent actions prominent? | No. Plain amber list items below the search widget, with no counts as badges in the nav. |
| 10 | Optimised for daily work? | Not yet. It reads as a "stats" page, not a work queue. |

**Recommended hierarchy (minimal widgets)**

1. **Header row**: greeting (guard against `undefined`, `:116`) + primary "Create ▾" (Job / Interview / Offer / Task).
2. **"Needs your action"**: a single list combining the server alerts, interviews awaiting my feedback, offers awaiting approval, overdue tasks and new applications on my jobs. Each row links with a filter.
3. **Today / next 7 days**: interview agenda (time, candidate, job, join link).
4. **Compact KPI strip (4 max)**: Active jobs (published only) · New applications (7 d) · Interviews this week · Offers out. Each links with a filter.
5. **Quick candidate search** (one line) with recent searches as chips. Saved searches move to Search.
6. **Pipeline snapshot** (optional, below the fold): stage counts with conversion %, clickable to a filtered Applications view.

Recent activity moves to the audit page or is removed. The token balance moves to the header.

---

## 10. Candidate Search Findings

**Architecture**
- `/org/candidates` hosts **two complete search UIs**: `AdvancedSearchPage` (the form, 1,153 lines) and `SearchPage` (results + its own form tabs + a full filter sidebar, 2,074 lines). `CandidateSearchEntry` picks one from URL heuristics (`AdvancedSearchPage.tsx:21-30`).
- `mode=form` is never generated, so **the advanced form cannot be reopened from results** except via a bare `/org/candidates` link.
- Filter vocabularies differ between the two. The advanced form has `earlyStartup`/`structuredHistory` insights (`AdvancedSearchPage.tsx:265-267`) that SearchPage lacks (`SearchPage.tsx:1282-1288`). `INDIA_WORK_AUTH` exists only in SearchPage (`:1350`). Scope checkboxes map unchecked → `"any"` vs a default of `"current"`.

**Search execution**
- The form builds the URL (`searchUrl()` adds `results=1`, a random `run`, `page=1`; `search-tools.ts:213-215`).
- Results use the URL as the source of truth and re-sync the draft on change (`SearchPage.tsx:403-409`).
- My pool: `GET /org/recruiter/candidates` (`:427-432`). Global: `POST /org/recruiter/global-search` (`:434-452`).

**Global pool defect (RP-011)**
- The advanced form always serialises its defaults (`includePreferred`, `includeUnknownSalary`, `includeUnknownNotice`, `booleanMode`, `excludeSynonyms`) into the URL (`AdvancedSearchPage.tsx:35-45`).
- None are in `globalSupportedFilters` (`SearchPage.tsx:290-291`), so the global query is disabled (`:450`).
- The UI shows the "unsupported filters" note *and* "Searching global talent pool…" indefinitely (`:1533-1535, 1562-1565`).

**AI states**
- "Find the right candidates with AI", "(AI-powered)" and the Bot icon (`AdvancedSearchPage.tsx:343, 418-420, 559`) front a **client-side regex extractor**: 35 skills, 17 cities (`search-tools.ts:235-271, 295-411`).
- VoiceSearch's "Generate Boolean" calls the same extractor (`VoiceSearch.tsx:279-286`).
- No tokens are spent and no AI endpoint is called.
- `jdError`/`voiceError` are never set, so their error UIs are dead.
- The JD tab button "Search Candidates" only extracts criteria (`SearchPage.tsx:796-803`).

**Reset**
- "Clear all" (form) resets to defaults (`:1072-1075`).
- "Reset all" (results) sets the URL to `{results:"1"}` but keeps the show-more toggles and the scope (`SearchPage.tsx:946-949`).

**Saved and recent searches**
- Both are server-side (`/searches`, `/recent-searches`). There is no delete for recent searches.
- Deleting a saved search has **no confirmation** (`SearchPage.tsx:1971-1979`).
- Every history click generates a new `run` and posts another recent-search record (`SearchHistory.tsx:54`), so duplicates are likely (Medium; NEEDS VALIDATION of server dedupe).

**Result presentation** (`ProfileCard`, `display.tsx:318-765`)
- Dense: about 15 elements per card.
- The "In resume" match is computed only from skills and summary, not the resume (`:366-374`).
- The phone always shows "Not shared" (`:643`).
- Verification is always "unverified" (`:142-145`), although the `isEmailVerified`/`isPhoneVerified` fields exist (`types.ts:28-29`).
- "Similar profiles" links to `#similar`, which matches no element (`:532`).
- "View Number" and the Resume pill use `window.location.href` (full reload, `:388, 393`).

**No-results**: present for both scopes. The saved-searches empty line also shows while loading (`:1952`).

**Recommendation**
- **One search page**: a top query bar (keywords + location + experience), with JD and Voice as input *modes* of the same bar.
- A **collapsible left filter rail** with grouped, progressively disclosed sections and an active-filter chip row above results. On ≤980 px the rail becomes a **filter drawer** (today the drawer exists only at ≤640 px).
- Scope (My / Global) becomes a URL-synced segmented control.
- The sticky results toolbar holds count, sort, density and bulk actions.
- Replace the "AI" copy with "Smart extract" unless a real AI endpoint is introduced (a product decision).

---

## 11. Candidate Profile Findings

**Hierarchy today**: toolbar → identity/contact card → long single-column body (summary, skills, employment, education, certifications, IT skills table, desired job, applications, **full PDF viewer**) → sidebar (video, notes, similar).

**What recruiters need immediately**
- name, headline, current role/company, experience, location, notice, salary;
- the contact state (locked or unlocked, plus the CTA);
- top skills and match against a selected job;
- applications to this org (stage badges);
- quick actions: Add to job, Message, Schedule, Folder, Note.

**Can move to tabs**: Resume (viewer), Experience & education, Skills detail (IT skills table), Notes & activity, Similar candidates, Video.

**Resume viewer** (`ResumeSection.tsx`)
- react-pdf with page and zoom controls (aria-labelled, `:191-211`), `ResizeObserver` fit (`:58-70`), abortable blob preview (`:72-114`), error and retry (`:180-187`). Good behaviour.
- It sits inline in the main column and loads the whole file into memory. On a long profile it dominates the page height.
- `.r-cv` height drops to 450 px at ≤640 px (`recruiter.css`, 640 media block).
- **Recommendation**: a "Resume" tab or a split-view right pane with a "Pop out" option.

**Privacy and contact unlock (must preserve)**
- Contact (email, tel, wa.me) renders only when the server returns `c.contact` (`ProfilePage.tsx:~330-355`). The locked resume state loads **no document** (`ResumeSection.tsx:155-167`; comment at `recruiter.css` "Click-to-unlock resume").
- The unlock is org-wide and one-time: "View and download again without another charge" (`ProfilePage.tsx:368`).
- It requires `candidates.resume.view` (`:369`).
- Global-pool candidates (`hasOrgBridge=false`) hide notes, similar, video and toolbar actions (`:219`).
- **Defects**:
  - no confirmation before the 2-token spend (RP-001);
  - the CTA shows only when `hasResume` (RP-012);
  - the cost "2" is hard-coded rather than `unlockCost` (`types.ts:78`).

**Video** (`RecruiterVideoProfilePanel.tsx`)
- 1-token unlock with `window.confirm` (`:329`).
- Raw `fetch` with a bearer token read from storage (`:268-285`); full blob download for local playback (`:349-352`); no retry (`:399`); its own hex palette (`:362-386`).

**AI matching / similar**
- Skills match / Also viewed tabs (no ARIA, `:534-547`), a job picker, and a 5-token AI rerank with `window.confirm` (`:581-586`).
- The result is reset on job or mode change (`:130-132`).
- There is no history of AI runs on the profile.

**Notes**: add-only, no edit or delete, no success toast (`:140-148`). `CommentModal` keeps a separate cache key (`["candidate-notes", id]`) and shows "No comments" on error (`CommentModal.tsx:46-70, 226-311`).

**Not on the profile**
- add to folder (exists only in search results);
- candidate-scoped interview scheduling ("Interviews" links to the global list);
- inline messaging (it links to Messages).

**Edit profile**: `ProfileEditor` sheet with a writable-field whitelist (`ProfileEditor.tsx:46-86`). Escape or a backdrop click discards edits without a prompt (RP-057).

---

## 12. Applications and Pipeline Findings

**Stage model** (server-authoritative)

`ApplicationStage` = APPLIED, SCREENING, SHORTLISTED, INTERVIEW, OFFER, HIRED, REJECTED, WITHDRAWN (`schema.prisma:346-355`; FE type `lib/api.ts:117`).

Transitions (`BE/common/org-workflows.ts:86-95`):

| From | To |
|---|---|
| APPLIED | SCREENING, SHORTLISTED, REJECTED, WITHDRAWN |
| SCREENING | APPLIED, SHORTLISTED, REJECTED, WITHDRAWN |
| SHORTLISTED | SCREENING, INTERVIEW, REJECTED, WITHDRAWN |
| INTERVIEW | SHORTLISTED, OFFER, REJECTED, WITHDRAWN |
| OFFER | INTERVIEW, HIRED, REJECTED, WITHDRAWN |
| REJECTED | SCREENING |
| HIRED, WITHDRAWN | none (terminal) |

Server rules (`BE/hiring/applications.service.ts:414-475`):
- REJECTED needs a reason when `rejectReasonRequired` is on, which is the default (`schema.prisma:441`).
- HIRED needs an ACCEPTED offer.
- Optimistic concurrency returns a 409.
- The reason is at most 500 characters (`BE/hiring/dto.ts:147-155`).
- Bulk moves accept 1–100 ids and return `{moved, failed[]}` with HTTP 200 (`:526-543`).

**End-to-end trace**

| Step | Mechanism | Evidence |
|---|---|---|
| Candidate applies | Candidate portal creates the application (APPLIED) | backend candidate module (not audited in depth) |
| Screening / shortlisting | Manual moves: detail buttons, pipeline select, bulk | `applications.tsx:313-324`; `pipeline.tsx:231-247`; `applications.tsx:104-122` |
| Interview | Schedule only at SHORTLISTED or INTERVIEW; SHORTLISTED auto-moves to INTERVIEW | `BE/hiring/interviews.service.ts:139, 144` |
| Offer | Create only at INTERVIEW or OFFER; INTERVIEW auto-moves to OFFER; one open offer per application | `BE/hiring/offers.service.ts:19, 107-112` |
| Hire | Offer accept → application HIRED | `offers.service.ts:178-181` |
| Reject | Reason dialog; reason stored and shown as a banner | `applications.tsx:309, 447-458` |

**Capability matrix**

| Capability | Status | Evidence |
|---|---|---|
| Table view | **Yes** (applications list, per-job pipeline table) | `applications.tsx:124-168`; `pipeline.tsx:181-267` |
| Kanban view | **No.** No board, no drag-drop. The pipeline button uses a `KanbanSquare` icon | `jobs.tsx:656-662` → **proposed enhancement** |
| Stage progress tracking | Stage history list (from → to, actor, reason, time) | `applications.tsx:390-416` |
| Bulk stage updates | Yes, with `ats.bulk`; but the reject reason is broken (RP-004), the stage select ignores transitions, and selection persists across pages (RP-008) | `applications.tsx:104-122` |
| Bulk on mobile | No: mobile cards have no checkboxes | `DataTable.tsx:114-129` |
| Undo | Yes (toast), but it reports false success (RP-007) | `applications.tsx:80-95` |
| Candidate comparison | **No** → proposed enhancement | — |
| Recruiter assignment | UI exists, gated on `applications.assign`, **which is outside the recruiter ceiling**. Recruiters see only the "Assigned to me" filter | `applications.tsx:337-349`; `org-permissions.ts:103-132` |
| Interview handoff | "Schedule interview" on detail at the right stages | `applications.tsx:296-300, 459` |
| Offer handoff | "Create offer" on detail | `:301-305, 460` |
| Rejection handling | Reason dialog; the banner shows the reason; reverse only to SCREENING. No rejection templates or candidate email | — |
| Notes | Add-only, unlabeled input, Enter does not submit | `applications.tsx:417-443` |
| Activity / audit history | Stage history only; no assignment, note or AI run events | `:390-416` |
| Search | List: whole-string match, so full names fail. Pipeline: tokenised | `applications.service.ts:67-75` vs `136-147` |
| Sorting | **None** (no sortable columns) | — |
| Pagination | Server side, 25 per page (list), 20/50/100 (pipeline) | `applications.tsx:63-68`; `pipeline.tsx:138-148` |
| URL sync | List: none (only reads `?stage` once). Pipeline: full | `applications.tsx:52-61`; `pipeline.tsx:35-44` |
| AI match | 5 tokens via `TokenButton` (hard-coded cost) | `applications.tsx:325-336` |

**Production-grade opportunities that need no backend change** (UI/frontend only)
- A Kanban board per job built on `GET /org/jobs/:id/pipeline` + `POST /move`, with server `transitions` driving the drop targets.
- Transition-aware bulk select (intersect the transitions of the selected rows).
- URL-synced filters; sortable columns (client-side for the current page only, unless the API supports sort; NEEDS VALIDATION); filter-aware empty states; error states.
- Inline stage stepper on the detail page; unified activity feed (stage history + interviews + offers, already in the detail payload).

**Needs backend**: candidate comparison (multi-fetch is possible client-side), assignment for recruiters (permission change), full-name search on the list, rejection templates/emails, an activity log of notes and assignments.

---

## 13. Job Creation and Management Findings

**Lifecycle** (`BE/common/org-workflows.ts:26-72`; `BE/jobs/jobs.service.ts`)

`JobStatus` = DRAFT, IN_REVIEW, PUBLISHED, PAUSED, CLOSED, ARCHIVED (`schema.prisma:324-331`).

| Action | From → To | Permission | Recruiter default? |
|---|---|---|---|
| submit | DRAFT → IN_REVIEW (when approval is required) | jobs.update | yes |
| publish | DRAFT → PUBLISHED (when approval is not required, or the actor can approve); first publish charges **50 tokens** (`org-workflows.ts:12`; `jobs.service.ts:208-222`) | jobs.publish | **no (optional grant)** |
| approve / reject | IN_REVIEW → PUBLISHED / DRAFT (reject needs a note ≤500, `jobs.service.ts:201`; `jobs/dto.ts:150-155`) | jobs.approve | never |
| pause / resume | PUBLISHED ↔ PAUSED | jobs.update / jobs.publish | pause yes, resume optional |
| close / reopen | PUBLISHED or PAUSED → CLOSED / CLOSED → PUBLISHED | jobs.update / jobs.publish | close yes |
| archive | DRAFT or CLOSED → ARCHIVED | jobs.archive | never |
| duplicate | → new DRAFT "(copy)", deadline not copied (`jobs.service.ts:247-274`) | jobs.create | yes |
| edit | allowed in DRAFT, IN_REVIEW, PUBLISHED, PAUSED (`org-workflows.ts:72`) | jobs.update | yes |

The UI's `availableActions` mirrors this matrix (`jobs.tsx:526-545`). **Preserve it.** Publish and approve use `TokenButton` with the server `publishCost` and `alreadyCharged` (`:612-616`).

**Default recruiter flow**: create DRAFT → Submit → wait for admin approval → manage. A recruiter cannot publish unless granted `jobs.publish`.

**Job form** (`jobs.tsx:201-510`)
- **Schema and validation**: zod, required title (3–150), description (≥20), workMode, employmentType, openings; cross-field min ≤ max for experience and salary (`:201-230`).
- **Fields on screen** (left card): type, "Schedule job post" (**dead static note**, `:377-382`), expiry, "Notify me for" (**writes global notification preferences immediately**; checked state mismatched, `:246-257, 388-406`).
- **Fields on screen** (right card): title (placeholder "Search job title", `:413`), Experience\* (actually optional; Fresher/Experienced toggle with a hard-coded max of 5, `:417-451`), AI generate, description (plain textarea), required/preferred skills (comma text), location, work mode, salary (no currency).
- **In the schema and shown on the detail page but not editable**: responsibilities, screening questions, department, openings, education, industry, currency (RP-009).
- **Clearing**: optional values cannot be cleared on edit (`jobs.tsx:321-330` + `jobs.service.ts:46-67`).
- **AI generate**: calls the nonexistent `POST /org/ai/generate-job-content` (`:266`). It is a plain `Button` (no cost shown; it would cost 10 tokens via `ai.service.ts:431`), has no `ai.use` gate, and overwrites fields with no confirmation (RP-003).
- **Draft saving**: create always makes a DRAFT. No autosave. `beforeunload` only, so in-app navigation loses edits (`:305-312`).
- **Expiry**: not enforced on the org side; enforced only for candidate applications (`candidate-applications.service.ts:83-84`).
- **Job performance**: no views, conversion or time-to-fill stats. The stage counts on the detail page are not links (`:652-673`) and may differ from the pipeline for assigned-only scope (Medium).

**Form pattern recommendation**: a **section-based single page with a sticky section navigator** (Basics · Role details · Requirements · Compensation · Screening · Publishing), plus a sticky footer (Save draft / Submit or Publish with token cost). The form has about 20 fields with conditional AI assistance and an approval step. That is too many for a flat form, but there is no branching that would justify a wizard. Recruiters frequently edit a single section later, which a wizard makes slower.

---

## 14. Interview Management Findings

**Statuses**: SCHEDULED, FEEDBACK_PENDING, COMPLETED, CANCELLED, NO_SHOW (`schema.prisma:363-369`). **Modes**: VIDEO, PHONE, ONSITE (`:357-361`). Transitions run from SCHEDULED only (`org-workflows.ts:102-111`).

| Area | Current behaviour | Evidence | Issue |
|---|---|---|---|
| List tabs | Upcoming (`from=now&status=SCHEDULED`), Awaiting my feedback (`mine=true&to=now` + client filter `myFeedbackDue`), Past, All. Tab not in the URL except the `?mine=true` entry | `interviews.tsx:63-123` | RP-019; no search, status or job filters; no calendar view |
| Scheduling | Pick an application (detail page or picker) → sheet: title, `datetime-local` (future), duration 15–480, mode, link/location (free text), notes, panel checkboxes | `interviews.tsx:188-365`; `ApplicationActionPage.tsx` | No timezone label; member timezone ignored (`schema.prisma:425`); panel list has no search |
| Panel | Self preselected; others need `interviews.assign_interviewer` | `interviews.tsx:225-239, 332-365` | Disabled Schedule button with no hint (`:291`) |
| Reschedule | Same sheet, `PATCH`; always sends the full panel | `interviews.tsx:260`; `interviews.service.ts:44, 176, 189` | RP-020 |
| Cancel / no-show | Confirm dialogs; no reason field; nobody is notified | `interviews.tsx:477-497`; `interviews.service.ts:203-212` | — |
| Mark as done | No confirmation (irreversible) | `interviews.tsx:480-485` | RP-042 |
| Feedback / scorecard | Rating 1–5, recommendation (STRONG_YES…STRONG_NO), strengths, concerns, notes; one per interviewer; no edit; no competencies | `interviews.tsx:403-409, 536-581`; `schema.prisma:662-677` | Form shown before start (`interviews.service.ts:129-133` vs `:218`); peers' feedback visible before submitting (`:126`) |
| Completion | COMPLETED when every panelist has submitted, otherwise FEEDBACK_PENDING | `interviews.service.ts:234-236` | — |
| Notifications | Interviewers are notified on schedule/reschedule; **the candidate is never notified** | `interviews.service.ts:165-170, 198-199` | RP-024 (backend) |

**Recommendations**
- An agenda/calendar view (week) alongside the table.
- URL-synced tabs with counts.
- A scorecard drawer that opens from the "Awaiting feedback" queue.
- Hide peer feedback until own submission (a product decision; backend change).
- A timezone label on every time.
- Reasons for cancel and no-show.

---

## 15. AI Interview Integration Findings

| Capability | Backend | Recruiter UI | Candidate UI | Evidence |
|---|---|---|---|---|
| AI interview-question generator (job level, 8 questions, Gemini, 10 tokens) | **Yes** | **Yes**: "Suggest interview questions" on job detail → copyable sheet | — | `BE/money/ai.service.ts:467-485`; `money.controller.ts:145-150`; `jobs.tsx:740-742, 771-773` |
| Persist questions to an interview/scorecard | No | No | — | — |
| AI interview invitation / session / transcript / scoring / recommendation | **No model, no endpoints** | **No** | — | no AI-interview model in `schema.prisma`; `InterviewMode` has no AI type (`:357-361`) |
| Candidate "video interview" | **Stub** endpoints return `COMING_SOON` / `enabled:false` | — | "Coming soon" modal; reports stub returns `[]`; step flagged off | `backend/src/modules/candidate/profile/candidate-onboarding.controller.ts:104-134`; `frontend/src/portals/candidate/lib/profileApi.ts:101-107`; `.../onboarding/Step5VideoInterview.tsx:40-41` |
| `videoInterviewStatus` on candidate profile | Enum + field exist; feeds the completion score | — | — | `schema.prisma:298-303, 1257`; `candidate-scoring.service.ts:408` |
| Resume-based AI | AI match (5), resume parse (5), AI similar rerank (≤5) | Match on the application detail page; AI similar on the profile | — | `money.controller.ts:117-156`; `applications.tsx:325-336`; `ProfilePage.tsx:111-129` |
| Permissions | `ai.use` (recruiter yes); `ai.govern` (admin) toggles org AI; calls are blocked when off | AI tools page shows status; non-governors see only their own runs (not stated in the UI) | — | `insights.tsx:151-210`; `ai.service.ts:218-220, 490` |

**Missing integration points (all backend + UI)**: an AI-interview domain model; recruiter invite flow from an application; candidate participation status on the application detail page; AI assessment summary and score on the scorecard; persisted question sets; an `AI` interview mode; candidate-side interview listing (`GET /candidate/interviews` is missing).

Out of scope but notable: **the candidate dashboard shows mocked "Upcoming interviews"** (`frontend/src/portals/candidate/.../dashboard/dashboardApi.ts:73-125`).

**Design implication**: design an "AI screening" slot on the application detail page and the interview list as a **future** module. Do not present it as existing.

---

## 16. Offer Management Findings

**Statuses**: DRAFT, PENDING_APPROVAL, APPROVED, SENT, ACCEPTED, REJECTED, EXPIRED, WITHDRAWN (`schema.prisma:378-387`).

State machine and permissions (`org-workflows.ts:114-149`; `offers.service.ts:158-218`):

| Action | Permission | Transition | UI confirm? |
|---|---|---|---|
| submit / "Finalise" | offers.create | DRAFT → PENDING_APPROVAL (or → APPROVED if `offerApprovalRequired=false`) | No |
| approve | offers.approve (never recruiter) | PENDING_APPROVAL → APPROVED; **not the creator** (`:163-165`) | No |
| send back (reject) | offers.approve | → DRAFT; **note required by the server** (`:166`) | Dialog, but the note is optional in the UI → RP-006 |
| send | offers.send (recruiter: optional grant) | APPROVED → SENT; candidate email has no details (`:208-218`) | Yes |
| accept / decline / expire | offers.send | SENT → ACCEPTED (application → HIRED) / REJECTED / EXPIRED | accept yes; **decline and expire no** |
| withdraw | offers.create | open → WITHDRAWN | Yes (danger) |

- **Eligibility**: the application is at INTERVIEW or OFFER; only one open offer per application (409). The picker does not flag an existing open offer (`ApplicationActionPage.tsx:26-28, 66-72`).
- **Fields**: title, salary (integer ≥0; the error text says "positive"), currency (free text, length 3), joining date, expiry, notes. There is no cross-date validation, and clearing dates on edit is ignored (`offers.tsx:155-207`).
- **Candidate response**: **recorded manually by the recruiter**. There is no candidate-portal offer view or response endpoint.
- **History**: timeline newest-first with from → to, actor, note, time (`offers.tsx:458-483`). Good. Preserve it.
- **Notifications**: approvers are notified on submit; the creator on approve or send-back; the candidate by email on send (`offers.service.ts:192-218`).
- **List**: chips omit EXPIRED/WITHDRAWN; no search UI although the backend supports `search` (`offers.tsx:96-104`; `offers.service.ts:42-48`).
- **For a default recruiter** (no `offers.send`, never `offers.approve`), the offer flow ends at "Submit". The UI must clearly show "Waiting for approval by …" and "Sending requires permission".

**Recommendations**: a status stepper on the detail page (Draft → Approval → Approved → Sent → Response); a role-aware primary action; confirmations for decline/expire; a required note in send-back; Expired/Withdrawn filters and search.

---

## 17. Messaging Findings

Messages page: `pages/engagement.tsx:51-216`. Backend: `BE/workspace/engagement.service.ts:275-355`.

- **Token model (must preserve)**:
  - The recruiter's first message to a candidate costs **2 tokens once per thread**, via `RECRUITER_CONVERSATION_OPEN`, with the idempotency key `recruiter-conversation:{threadKey}`. Follow-ups are free (`:319-333`).
  - Sending needs a `requestId` (`:288`).
  - Blocked when the inbox is inactive, the candidate blocked the org, or there is no consent and no application (`:295-297`).
- **Frontend cost logic**:
  - `openingCost = isRecruiter && !messages.some(m=>m.mine) ? 2 : 0` (`engagement.tsx:77-78`). This is computed on *loaded pages only*, so a false "Start · 2 tokens" prompt is possible on long threads (RP-018). The server charges correctly.
  - The confirm dialog does not show the current balance (`:200-213`).
  - The cost is hard-coded in 7 places.
- **Layout**: list plus thread in a 3-column grid at md+; single pane with `?candidate=` on mobile; "← Back" below md (`:112-150`).
- **Live updates**:
  - 10 s polling of the list and thread (`:62, 64`). Candidate replies emit no socket event (`backend/src/modules/candidate/messages/candidate-recruiter-messages.controller.ts:85-110`).
  - This contradicts the "No polling" note in `realtime.ts:4`.
  - The unread badge can linger after opening a thread.
- **Composer**:
  - unlabeled textarea;
  - Enter sends and Shift+Enter adds a newline, undocumented;
  - `requestId` regenerated per keystroke (`:180`);
  - no attachments, no templates.
- **Bulk outreach** (from search): Email, WhatsApp, SMS sheets (§10, RP-002, RP-015).
- **Entry points**: "Message queries" (Jobs dropdown), More tools, profile "Message candidate". There is no unread count in the nav.

---

## 18. Folders, Tasks, and Other Tools

| Tool | Current | Evidence | Gaps |
|---|---|---|---|
| Folders | Create (inline, max 80 chars), client-side name filter, cards with count, open (→ search with `folderId`), delete with a good confirm | `FoldersPage.tsx:19-135` | No rename (no endpoint); membership is managed only from search; no success toast; the 100-folder limit is not surfaced (`recruiter.service.ts:860-865`); `refresh()` invalidates all talent queries (`:21`) |
| Tasks | Mine/Created, Open/Done, toggle with undo, creator-only delete, create sheet (title, details, due date, assignee) | `engagement.tsx:396-520` | No edit UI (`PATCH` exists, `workspace.controller.ts:173`); due date stored as UTC midnight, so "Overdue" shows early in IST (`:486`); delete has no confirm; `relatedType/Id` not exposed, so a task can't link to a candidate (except the profile "Reminder", which creates a task) |
| Notifications | All/Unread, click = mark read + navigate, mark all read, preferences | `engagement.tsx:230-379` | **No nav entry**; error shows "You're all caught up"; `message.reply` can't be muted (`org-events.service.ts:14-16`) |
| Saved searches | Server-side, share toggle | `SearchPage.tsx:550-574, 2037-2071` | Delete without confirm |
| Reminders | Profile "Set reminder" creates a task, honestly labelled ("no timed email/SMS") | `ProfilePage.tsx:637-682` | — |

---

## 19. Reports and Analytics Findings

**Reports** (`recruiter/ReportsPage.tsx`)
- **Tabs** (permission-built, `:44-56`): Usage summary and Inventory consumption (`tokens.read`), Job posting (`jobs.read.*`), Interview (`interviews.read`), Offer (`offers.read`). These match the screenshot (OBSERVED).
- **Date range**: first of the month → today in Asia/Kolkata (`:32-37`). Backend cap 366 days, not shown (`reports.service.ts:37-38`).
- **Summary cards**: resume unlocks (`feature='RESUME_VIEW'`) and tokens debited / refunded / net, for the period, daily and monthly (`:227-257`; `reports.service.ts:89`).
- **Table**: generic `String(row[c])` rendering (`:268-289`); pagination via the URL.
- **Export**: PDF/XLSX/CSV via an authenticated blob download (`:73-91`; `lib/api.ts:56-68`). Server side: `exports.run|reports.export.self`, forced self-scope, ≤10,000 rows (`reports.service.ts:392-412`).
- **Defects**:
  - export uses the *applied* URL filters, not the visible inputs; inputs desync when arriving from nav links (RP-048);
  - tabs lack ARIA (RP-047);
  - raw enum feature filter (RP-068);
  - `canExport`/`timeZone` are returned but unused.

**Analytics** (`insights.tsx:50-131`): for a recruiter, a one-person bar chart plus a job table. It overlaps Reports. Export is hidden (needs `analytics.export`). Recommend merging into Reports as an "Overview" tab.

**Tokens** (`pages/tokens.tsx`)
- KPIs (allocation), a price list from `wallet.costs`, and a "My activity" ledger. Amounts are **unsigned** (`:251`).
- A single-tab tab bar.
- A recruiter without an allocation sees admin wording ("Unallocated (yours to spend)", `:130`).
- Infinite skeleton on error (`:93`).
- No "Request tokens" call to action.

**AI tools / Audit**: informational. Audit shows raw action codes and JSON (`insights.tsx:244-282`). Low recruiter value; move to the account area.

---

## 20. Organisation and Recruiter Settings

| Page | What a recruiter can do | Evidence | Notes |
|---|---|---|---|
| Organisation (`/org/organisation`) | View only. Every field and toggle is disabled without `org.profile.update` / `org.settings.update` (not in the ceiling) | `settings.tsx:77, 120, 174-202` | Shows billing address and seat counts to recruiters; low value. Recommend an "About my organisation" read-only card in Profile instead |
| My profile (`/org/profile`) | Edit first/last name, job title, timezone (raw `<select>` of all IANA zones); change password (length ≥10 only; no confirm field) | `settings.tsx:320-395` | No notification preferences here (they live in the Notifications sheet); Save always enabled; infinite skeleton on error (`:346`) |
| Notification preferences | Mute types | `engagement.tsx:318-354` | Should move into Profile/Settings |
| Sign out | Avatar menu → `POST /org/auth/logout`, clear token and cache, hard redirect | `session.ts:73-85` | — |

---

## 21. Responsive Design Assessment (static code only — NOT VERIFIED in a browser)

**Breakpoint sources**
- Tailwind `sm 641 / md 981 / lg 1200 / xl 1440` (`tailwind.config.ts:5`).
- recruiter.css media queries at 1200, 980, 960, 780 and 640 px (`recruiter.css:641, 653, 677, 975, 1068, 1238, 1415, 1429, 2100, 2123, 2204`).

The two systems use **similar but not identical** breakpoints: 960 vs 981, and 780, which exists only in recruiter.css.

| Area | Likely degradation point | Evidence | Confidence |
|---|---|---|---|
| Recruiter top nav | ~1280–1366 px wraps to two rows; ≤640 px stacks (brand full width, select full width) | `recruiter.css:606-640, 669, 754-764` | INFERRED |
| Advanced search form | **All widths <~900 px**: the inline `1fr 340px` grid never collapses; the keyword row's fixed 200 px select | `AdvancedSearchPage.tsx:350, 564, 576` | High (code) |
| Search results | 641–980 px: a 200–240 px filter column squeezes cards; drawer only ≤640 | `recruiter.css:233-237, 645-648, 663, 702-715` | Medium |
| Sticky footers | The search footer is `fixed left:0 right:0`, with padding compensation (120/170 px) | `recruiter.css:1624-1637, 2131-2139` | Medium |
| Candidate profile | Collapses well at 1200/980/640 | `recruiter.css:410-414, 642-700` | High (code) |
| DataTable pages | <641 px switch to stacked cards. Columns marked `hideOnMobile` are dropped, so match %, assignee and updated disappear. No bulk selection on mobile | `DataTable.tsx:113-129` | High (code) |
| Form sheets | Fixed `grid-cols-2/3` pairs on phones (job, interview, offer forms) | `jobs.tsx:453, 486, 498`; `interviews.tsx:304, 317`; `offers.tsx:247, 259` | High (code) |
| Fixed widths | `w-36`, `w-40`, `w-44`, `lg:w-72` filter controls | `jobs.tsx:148-150`; `applications.tsx:107, 135, 148` | Medium |
| Messages | Proper single-pane mobile mode | `engagement.tsx:112-150` | High (code) |
| Modals | `Modal` `max-w-md`, `Sheet` full width up to `max-w-md/2xl` (OK on phones) | `ui.tsx:342, 362` | High (code) |
| WhatsApp recipients table | Inline `width:100%` in a scroll box; no horizontal overflow handling | `WhatsAppCampaignSheet.tsx:535-536` | Medium |

---

## 22. Accessibility Assessment (code inspection; no assistive-tech or automated testing performed — compliance NOT claimed)

| Topic | Status | Evidence |
|---|---|---|
| Semantic landmarks | `nav aria-label` (recruiter and admin), `main`, `header` | `RecruiterNav.tsx:89`; `OrgShell.tsx:26, 253, 451` |
| Skip link | **Missing** | — |
| Form labels | Kit `Field` wraps in `<label>` (good). Errors are not linked via `aria-describedby` (`ui.tsx:107-114`). Many unlabeled inputs (RP-046) | `applications.tsx:107, 135, 148, 180, 340, 422, 457`; `engagement.tsx:178`; `insights.tsx:260`; `LanguageSelector.tsx:154-172`; `VoiceSearch.tsx:213-232` |
| Icon-only buttons | Kit close buttons are labelled (`ui.tsx:345`). Activity counts and star ratings rely on `title` / have no text alternative | `display.tsx:748-761`; `interviews.tsx:595-601` |
| Dialogs | `role=dialog aria-modal` but **no focus trap, initial focus, focus return or `aria-labelledby`** (Sheet/Modal). `window.confirm` in three token/destructive flows | `ui.tsx:336-369`; `ProfilePage.tsx:581-586`; `RecruiterVideoProfilePanel.tsx:329`; `SearchPage.tsx:1929` |
| Menus | Nav dropdown: Escape + `aria-expanded`; no `aria-haspopup`, no `role=menu`, no arrow keys. Avatar menu (recruiter): no ARIA, mouseleave-close | `RecruiterNav.tsx:28-63, 206-243` |
| Tabs | Kit `Tabs` has roles (no arrow keys). Reports, SearchPage source tabs and Profile similar tabs have none | `ui.tsx:416-436`; `ReportsPage.tsx:113-123`; `SearchPage.tsx:716-731`; `ProfilePage.tsx:534-547` |
| Toggle chips | `FilterChips`, city/notice chips and experience toggles lack `aria-pressed`. Some advanced-search chips have it | `ui.tsx:457-474`; `AdvancedSearchPage.tsx:221, 246, 617, 716`; `jobs.tsx:420-449` |
| Tables | Pipeline is exemplary (caption, scope, `aria-pressed`, `aria-busy`, labelled move select). `DataTable` rows: `tabIndex` + Enter only, no role; mobile cards keyboard-unreachable | `pipeline.tsx:156-299`; `DataTable.tsx:90-95, 118` |
| Live regions | Toaster `role=status aria-live=polite` (`toast.tsx:47`); `QueryError role=alert`. Messages has no live region for incoming messages | — |
| Invalid nesting | `<Link><Button>` (interactive inside interactive) | `jobs.tsx:118, 629, 657`; `OrgPortal.tsx:67-69` |
| Colour contrast (INFERRED, not measured with a tool) | White on `#cf5400` (recruiter primary button, 14 px/500) ≈ 4.3:1, possibly below AA 4.5:1. `--color-action #bc4b00` exists for this purpose but is unused by `.r-primary`. Placeholder `#82756b` on `#fffdf9` ≈ 4.5:1 (borderline). 10–11 px metadata text in messages, badges and nav captions | `recruiter.css:109-112, 162-165`; `variables.css:18`; `engagement.tsx:162` |
| Reduced motion | Guard only for `.r-candidate` hover; VoiceSearch gradient animation and Tailwind `animate-pulse`/`animate-spin` are unguarded | `recruiter.css:769-776`; `VoiceSearch.tsx:189-211` |
| Page titles | Same `document.title` on every page | `OrgShell.tsx:395-401` |

---

## 23. Frontend Performance Assessment

**Confirmed from code**

| # | Issue | Evidence |
|---|---|---|
| 1 | Messages: duplicate list and thread queries, plus 10 s polling on both, in addition to infinite queries | `engagement.tsx:61-64` |
| 2 | Video panel downloads the full video blob for local playback; the resume preview loads the full PDF into memory | `RecruiterVideoProfilePanel.tsx:349-352`; `ResumeSection.tsx:72-114` |
| 3 | `FoldersPage.refresh()` invalidates every talent query (search, reports) on each folder change | `FoldersPage.tsx:21` |
| 4 | `searchUrl()` creates a new `run` UUID at render time for every history link | `search-tools.ts:213-215`; `SearchHistory.tsx:54` |
| 5 | Search results render all items in the page (≤50) with heavy cards. There is no virtualisation, which is acceptable at this page size | `SearchPage.tsx:1771-1848` |
| 6 | Fonts: Google Fonts (DM Sans + Fraunces) plus four Inter weights via @fontsource are loaded together | `globals.css:1`; `recruiter.css:1-4` |
| 7 | Route-level code splitting is in place (all pages lazy) and nav hover prefetches chunks (good) | `OrgPortal.tsx:19-58`; `OrgShell.tsx:61-62` |

**Potential risks (not measured)**

| # | Risk | Evidence |
|---|---|---|
| 1 | `SearchPage` (2,074 lines) keeps about 10 queries and mutations, draft state and four sheets in one component, so any state change re-renders the whole tree | — |
| 2 | react-pdf + pdfjs worker + annotation/text-layer CSS load on the profile route | `ResumeSection.tsx:3-15` |
| 3 | Recharts on the dashboard (the first route) | — |
| 4 | About 530 inline style objects are re-created every render | — |
| 5 | The `PageSkeleton` → content swap and the 340 px history column may cause layout shift | — |

No bundle analysis or runtime profiling was performed. **No performance metrics are claimed.**

---

## 24. State Management and API Dependency Map

**Risk key**: **L** = low risk to restyle; **M** = careful (mutation or URL state); **H** = high (tokens, outbound communication, irreversible state).

| Page | Hook / service | API endpoints | Data consumed | Mutations | Dependencies | Risk |
|---|---|---|---|---|---|---|
| Shell | `useMe`, `useLogout`, `useRealtime` | `GET /org/auth/me`, `POST /org/auth/logout`, WS `/org-realtime` | user, org, permissions, unread, tokens | logout | everything (permissions) | M |
| Dashboard | `useQuery(qk.dashboard)` | `GET /org/dashboard`; recent/saved searches | alerts, kpis, funnel, activity | — | — | L |
| Advanced search | local state → `searchUrl` | none (history only) | — | — | URL contract `search-tools.ts:1-73` | M |
| Search results | `useQuery` ×5, `useMutation` ×8 | `GET /org/recruiter/candidates`, `POST …/global-search`, `GET …/search-suggestions`, `POST …/global-candidates/:id/unlock`, `POST …/recent-searches`, folders, searches | candidates, masked global candidates | **unlock (tokens)**, folder CRUD/membership, save/delete search | `talentKeys`, URL params | **H** |
| Bulk email / WhatsApp / SMS | sheet-local | `POST /org/recruiter/email/preview`, `GET /email/:batchId`, `POST /email/:id/send`; `/whatsapp/preview|send`; `/sms/preview|send` | previews, batches | **sends to candidates** | sessionStorage draft | **H** |
| Profile | `useQuery` detail/similar/jobs; mutations | `GET /org/recruiter/candidates/:id`, `GET /candidates/:id/similar`, `POST …/ai-similar`, `POST /candidates/:id/viewed`, `POST /org/candidates/:id/notes`, `POST /org/tasks`, unlock (org/global), `PATCH …/profile`; video endpoints (raw fetch) | full profile, contact (post-unlock) | **unlock, AI, video unlock (tokens)**, notes, task, edit | `qk.tokens`, `qk.me` | **H** |
| Applications list | `useQuery(qk.applications.list)` | `GET /org/applications`, `POST /org/applications/bulk-move` | rows, meta | bulk move, undo | `qk.pipeline.all` | **H** (stage) |
| Application detail | `useQuery(qk.applications.detail)` | `GET /org/applications/:id`, `POST /:id/move`, `PATCH /:id/assign`, `POST /org/ai/match/:id`, notes; `GET /org/members/options` | `allowedMoves`, history, interviews, offers | **move (optimistic)**, assign, **AI match (tokens)**, note | interview/offer sheets | **H** |
| Pipeline | `useQuery(qk.pipeline.job)` | `GET /org/jobs/:id/pipeline`, `POST /org/applications/:id/move` | rows, `stages`, `transitions`, counts | move | URL params | **H** |
| Jobs list | `useQuery(qk.jobs.list)` | `GET /org/jobs` | rows | — | — | L |
| Job form | RHF + zod | `GET /org/jobs/:id`, `POST /org/jobs`, `PATCH /org/jobs/:id`, `GET|PUT /org/notifications/preferences`, `POST /org/ai/generate-job-content` (**missing**) | job | create/update, prefs | — | M |
| Job detail | `useQuery(qk.jobs.detail)` | `GET /org/jobs/:id`, `POST /:id/actions/:action`, `POST /:id/duplicate`, `PUT /:id/assignees`, `POST /org/ai/improve-jd/:id`, `/interview-questions/:id` | job, stageCounts, publishCost | **publish (50 tokens)**, status actions, duplicate, **AI (10 tokens)** | `qk.tokens`, `qk.me` | **H** |
| Interviews | `useQuery(qk.interviews.*)` | `GET /org/interviews`, `POST /org/interviews`, `PATCH /:id`, `POST /:id/actions/{complete,cancel,no_show}`, `POST /:id/feedback`, `GET /org/members/options` | rows, detail, feedback | schedule, reschedule, actions, feedback | `qk.applications.all`, `qk.pipeline.all` | **H** |
| Offers | `useQuery(qk.offers.*)` | `GET /org/offers`, `POST /org/offers`, `PATCH /:id`, `POST /:id/actions/:action` | rows, detail, history | create, edit, submit/approve/send/accept/decline/expire/withdraw | `qk.applications.all` (not pipeline) | **H** |
| Messages | `useInfiniteQuery` ×2 + polls ×2 | `GET /org/messages`, `GET /org/messages/:candidateId`, `POST /org/messages/:candidateId` | threads, messages | **send (first = 2 tokens)** | `qk.tokens`, `qk.me` | **H** |
| Tasks | `useQuery(qk.tasks.list)` | `GET/POST /org/tasks`, `POST /:id/toggle`, `DELETE /:id` | tasks | create, toggle, delete | `qk.dashboard` | M |
| Notifications | `useQuery(qk.notifications.list)` | `GET /org/notifications`, `POST /:id/read`, `POST /read-all`, `GET/PUT /preferences` | items | mark read, prefs | `qk.me` | L |
| Folders | `useQuery` | `GET/POST/DELETE /org/recruiter/folders` | folders | create, delete | `talentKeys` | M |
| Reports | `useQuery` | `GET /org/recruiter/reports`, `GET /org/recruiter/reports/export` | report data | download | URL params | L |
| Tokens | `useWallet`, ledger | `GET /org/tokens/wallet`, `GET /org/tokens/my-ledger` | wallet, ledger | — | — | L |
| AI / Analytics / Audit | `useQuery` | `GET /org/ai/runs`, `GET /org/analytics/team|jobs`, `GET /org/audit` | — | (AI toggle: admin) | — | L |
| Profile/Org settings | `useQuery` | `GET/PATCH /org/profile`, `POST /org/profile/password`, `GET /org/organisation`, `GET /org/settings` | — | profile, password | — | M |

**Realtime invalidation** (`lib/realtime.ts:16-25`)
- `interview.updated`, `offer.updated`, `notification.created`, `token.balance_changed`, `task.updated` and `message.created` invalidate their prefixes.
- No event invalidates `pipeline`.
- Candidate replies never emit an event.

**Cache gaps**

| Action | Missing invalidation | Evidence |
|---|---|---|
| Offer accept | `pipeline` | `offers.tsx:374-377` |
| Stage moves | `jobs` (stage counts) | `pipeline.tsx:73-77`; `applications.tsx:223-227` |
| Global unlock | `tokens` / `me` | `SearchPage.tsx:467-468` |
| Feedback | `applications` | `interviews.tsx:429-432` |

**Filter / URL synchronisation**
- Full: Pipeline, Search results (except scope), Reports (`type`/`page`/applied dates).
- Read-once: Applications (`stage`), Jobs (`status`/`view`/`search`), Offers (`status`), Interviews (`mine`).
- None: everything else.

**Low-risk vs high-risk UI changes**

- **Low risk**: restyling the kit primitives, `PageHeader`, cards, badges, layout grids, nav shell, dashboard layout, reports/tokens/analytics presentation, empty/error states.
- **High risk**: anything touching
  - `TokenButton`, the unlock buttons and the message composer's cost logic;
  - stage move controls (`allowedMoves`/`transitions` must stay server-driven);
  - `availableActions` (jobs) and `ACTIONS`/`BY_STATUS` (offers, `offers.tsx:308-356`);
  - interview panel permission logic;
  - bulk-communication sheets;
  - `ResumeSection`'s locked/unlocked rendering;
  - `ProfileEditor`'s field whitelist.

---

## 25. Permissions and Workflow Safety

### 25.1 Workflow traces

| Workflow | Trigger | Preconditions | FE validation | API | Success → UI | Error → UI | Navigation | Permission | Redesign risk |
|---|---|---|---|---|---|---|---|---|---|
| Contact/resume unlock | "Unlock contact & resume · 2 tokens" (search card / profile / resume section) | not yet unlocked; `hasResume` (profile); wallet | disabled if no `candidates.resume.view` | `POST /org/candidates/:id/unlock` or `/org/recruiter/global-candidates/:userId/unlock` | optimistic contact set (profile); toast "2 tokens charged" (search) | inline `role=alert` (profile), toast | stays | `candidates.resume.view` + balance | **H**: add a confirm; keep the idempotent single-flight ref (`ProfilePage.tsx:200-204`) |
| Message start | Send in an empty thread | consent/application; inbox active | non-empty body | `POST /org/messages/:candidateId {body, requestId}` | toast with `chargedTokens`; invalidate tokens/me | body restored, toast | stays | `messages.use` | **H**: keep `requestId` idempotency |
| Bulk email | Bulk bar "Email" → sheet → preview → send loop | selection; SMTP configured | step validation | preview, batch, send loop | per-recipient status | per-item | stays | `messages.use` + `candidates.read` + `candidates.resume.view` | **H**: RP-002 |
| Stage move | Detail button / pipeline select / bulk | allowed transition; reason if rejecting | reason dialog (inconsistent) | `POST /move`, `/bulk-move` | optimistic (detail) or refetch; undo toast (bulk) | rollback, toast | stays | `ats.move` / `ats.bulk` | **H**: keep server `allowedMoves`/`transitions` |
| Schedule interview | Detail CTA or picker | stage SHORTLISTED/INTERVIEW; ≥1 panelist | zod; future time | `POST /org/interviews` | invalidate; sheet closes | toast | stays (detail) | `interviews.schedule`; `assign_interviewer` for others | M |
| Submit feedback | Scorecard form | interviewer; started; not yet submitted | rating/recommendation required | `POST /:id/feedback` | invalidate; status recomputed | toast | stays | `interviews.feedback.write` | M |
| Offer create → submit | Detail CTA / picker → sheet → Submit | stage INTERVIEW/OFFER; no open offer | zod | `POST /org/offers` → `POST /:id/actions/submit` | navigate to offer | toast (409 etc.) | `/org/offers/:id` | `offers.create` | M |
| Offer approve / send | Detail actions | not the creator (approve) | — | `POST /:id/actions/:action` | `setQueryData` + invalidate | toast | stays | `offers.approve` / `offers.send` | **H**: keep the self-approval guard and banner |
| Job publish | Detail "Publish" (`TokenButton`, 50) | DRAFT; approval rules | — | `POST /org/jobs/:id/actions/publish` | invalidate jobs/tokens/me | toast | stays | `jobs.publish` (+ approve rules) | **H** |
| AI match / questions / improve | `TokenButton` | `ai.use`; org AI enabled | — | `POST /org/ai/*` | result/sheet; invalidate tokens | toast | stays | `ai.use` | **H** |
| AI similar | button + `window.confirm` | skills mode; has similar results | — | `POST …/ai-similar` | replaces list | toast | stays | `ai.use` (server) | **H** |
| Video unlock | button + `window.confirm` | video exists | — | `POST /recruiter/candidates/:id/video-profile/unlock` | playback | text | stays | server | **H** |
| Report export | Download | tab allowed; ≤10,000 rows; ≤366 days | — | `GET /org/recruiter/reports/export` | file download | toast | stays | `exports.run|reports.export.self` | L |

### 25.2 Permission effects for recruiters

| Domain | Default recruiter | Optional grant | Never |
|---|---|---|---|
| Job posting | create, update, submit, pause, close, duplicate | publish (50 tokens), resume, reopen | approve, archive, assign |
| Job approval | — | — | ✔ (cannot approve; sees "In review") |
| Candidate viewing | read, search, save, notes | — | — |
| Contact unlocking | `candidates.resume.view` | — | — |
| Messaging | `messages.use` (first message 2 tokens) | — | `messages.oversee` |
| Interviews | read, schedule, assign interviewers, feedback | — | — |
| AI | `ai.use` | — | `ai.govern` |
| Offers | read, create, submit, withdraw | send / record response | approve |
| Applications | read assigned, transition, `ats.move`, `ats.bulk` | — | read all, assign, configure stages |
| Reports | `analytics.self`, `reports.export.self` (self-scope forced) | — | org analytics, `exports.run` |
| Tokens | `tokens.read` | — | allocate, purchase, billing |
| Organisation settings | `org.profile.read` (read-only) | — | update, security, integrations |

### 25.3 Permission-sensitive UI that must be preserved

- Route `Guard`s and the `NO_OSA` exclusions (`OrgPortal.tsx:153-205`).
- Nav item filtering (`RecruiterNav.tsx`; `nav.ts`).
- Application detail: `can('interviews.schedule')` + stage, `can('offers.create')` + stage, `ats.move`, `ai.use`, `applications.assign`, `candidates.notes.write` (`applications.tsx:219, 296-349, 420`).
- Bulk: `ats.bulk` (`applications.tsx:104, 128`).
- Jobs: the `availableActions` matrix + `TokenButton` publish (`jobs.tsx:526-545, 612-616`); `jobs.create|update|assign`; `ai.use` (`:731`).
- Offers: `ACTIONS[*].perm` + `BY_STATUS` + the creator self-approval hide/banner + DRAFT-only edit + the "Finalise" label when approval is off (`offers.tsx:308-356, 386-439, 415, 427`).
- Interviews: `interviews.schedule` + SCHEDULED for management; `assign_interviewer` panel gating; server `canGiveFeedback` (`interviews.tsx:254, 335-343, 455, 536`).
- Profile: unlock disabled without `candidates.resume.view`; global-pool restrictions (`hasOrgBridge`); contact rendered only from the server.
- Messages: composer behind `messages.use`; recruiter-only cost logic (`engagement.tsx:54, 78, 170`).
- Reports: tab gating and export gating (`ReportsPage.tsx:44-56, 194-212`).
- Tasks: creator-only delete (`engagement.tsx:459`).
- Search bulk: Email requires `messages.use` + `candidates.read` + `candidates.resume.view` (`SearchPage.tsx:1706-1708`). WhatsApp and SMS only require `messages.use` (`:1722, 1736`). This is inconsistent; product to decide.

**Backend gaps to raise (security review required)**
- `GET /org/members/options` has no `@OrgPerms` and returns every active member with role (`BE/team/team.controller.ts:41-44`; `team.service.ts:125-132`).
- `GET /org/settings` has no `@OrgPerms` (`BE/workspace/workspace.controller.ts:72-73`).
- Notification preference GET/PUT have no permission check (`:131-139`). This is probably intended for self-service.

---

## 26. Existing Feature Coverage Matrix

**Class key**

| Code | Meaning |
|---|---|
| A | Implemented and usable |
| B | Implemented but visually weak |
| C | Partially implemented |
| D | UI exists, functionality unverified |
| E | Missing |
| F | Future optional |

| Area | Feature | Class | Evidence / note |
|---|---|---|---|
| Dashboard | KPIs, alerts, funnel, activity, quick search | B | §9 |
| Jobs | CRUD, approval state machine, duplicate, assignees, AI improve/questions | A/B | §13 |
| Jobs | AI generate on form | C (broken route) | RP-003 |
| Jobs | Responsibilities/screening/department/openings/education/industry editing | E (in UI) | RP-009 |
| Jobs | Scheduled posting | E (placeholder text) | `jobs.tsx:377-382` |
| Jobs | Job performance stats | E | — |
| Sourcing | My pool search with rich filters | A/B | §10 |
| Sourcing | Global talent pool + unlock | C | RP-011, RP-001 |
| Sourcing | "AI" JD/voice extraction | C (regex) | RP-014 |
| Sourcing | Saved / recent searches | A | server-side |
| Sourcing | Talent pools / folders | C | no rename, no in-page members |
| Profile | Profile, resume viewer, unlock, notes, similar, AI rerank, video, add to job, edit | A/B | §11 |
| Profile | Card phone / verification display | C (stub) | RP-013 |
| Pipeline | Table + server transitions + history | A/B | §12 |
| Pipeline | Kanban, comparison | E | proposed |
| Pipeline | Bulk move/reject/undo | C | RP-004, RP-007 |
| Interviews | Schedule, reschedule, cancel, no-show, scorecard | A/B | §14 |
| Interviews | Calendar view, ICS, candidate notifications | E | — |
| AI interviews | Invite/session/score | E (backend + UI) | §15 |
| Offers | Create, approval, send, record response, history | A/B | §16 |
| Offers | Candidate self-response | E | — |
| Communication | 1:1 messaging with token opening | A/B | §17 |
| Communication | Bulk email | D/C (sending needs SMTP; RP-002) | — |
| Communication | WhatsApp / SMS | D (provider config; drafts stub) | RP-015 |
| Collaboration | Notes | C (no edit/delete; no mentions) | — |
| Collaboration | Shared saved searches | A | — |
| Collaboration | Team assignment for recruiters | E (permission) | — |
| Tasks / reminders | Tasks | A/B (no edit) | — |
| Tasks / reminders | Timed reminders | E | — |
| Notifications | In-app inbox + preferences | C (not reachable from recruiter nav) | RP-016 |
| Notifications | Realtime for candidate replies | C (polling) | RP-017 |
| Reporting | 5 reports + export | A/B | §19 |
| Reporting | Analytics | B (overlap) | — |
| Auditability | Own audit log, stage/offer history | A/B | — |
| Tokens | Wallet, ledger, costs | B | — |

---

## 27. Missing Features and Enhancement Opportunities

**Scope key**

| Code | Meaning |
|---|---|
| UI | UI-only |
| FE | Frontend logic |
| API | Backend/API change |
| DB | Schema change |
| SEC | Security/compliance review |

| Priority | Enhancement | Scope | Rationale |
|---|---|---|---|
| Core | Global notifications bell + unread count + token chip in the recruiter header | UI | Data already in `me` (`OrgShell.tsx:329-347`) |
| Core | Error states everywhere (`DataTable` error prop, detail error) | UI/FE | RP-010 |
| Core | Consistent token-spend confirmation (unlock, AI, video) via one `TokenButton` | FE | RP-001, RP-023 |
| Core | Required-field parity (reject reason, send-back notes) | UI/FE | RP-004–006 |
| Core | URL-synced filters for Applications, Jobs, Interviews, Offers, search scope | FE | RP-030, RP-032 |
| Core | Kanban pipeline per job (drag-drop with server transitions) | UI/FE | uses existing endpoints |
| Core | Interview agenda/calendar view | UI/FE | uses `from`/`to` params |
| Core | Job form: expose all schema fields; allow clearing values | UI/FE + API (null handling, `jobs.service.ts:46-67`) | RP-009 |
| Core | Fix or remove AI generate | API (add route) or UI (remove) | RP-003 |
| Core | Candidate notifications for interviews | API | RP-024 |
| Core | Push candidate replies over the socket | API | RP-017 |
| Useful | Offer list search + Expired/Withdrawn filters | UI | backend supports search |
| Useful | Task edit + link to candidate/application | UI/FE (+ API for `relatedType`, already in the service) | — |
| Useful | Folder rename; in-folder member list and remove | API (rename) + UI | — |
| Useful | Notes edit/delete; unified activity feed | API | — |
| Useful | Recruiter assignment for recruiters | SEC + permission model | outside the ceiling |
| Useful | Hide peer feedback until own submission | API + product | bias |
| Useful | Real verification badges on cards | FE (fields exist) | RP-013 |
| Future | AI interview module (invite, status, score) | DB + API + UI + SEC | §15 |
| Future | Candidate offer self-service | DB/API + candidate UI + SEC | — |
| Future | Candidate comparison view | UI/FE | — |
| Future | Rejection templates and emails | API | — |
| Future | Timed reminders (email/SMS) | API | — |
| Future | Calendar sync / ICS | API | — |

---

## 28. Screen-by-Screen Redesign Blueprint

**Shared conventions** (apply to every screen)
- **Shell**: hybrid layout (§29).
- **Page header**: breadcrumb, H1 (24 px/600), meta line, right-aligned actions (one primary only).
- **Content width**: fluid up to 1440 px with 24 px gutters (16 px on mobile).
- **Density**: "comfortable" 40 px table rows; "compact" 32 px optional for lists.
- **States**: skeletons for loading; filter-aware empty states with a clear-filters action; inline error card with retry.
- **Accessibility**: one `Dialog` primitive (focus trap, labelledby, restore focus) for all confirms, including token spends.

| Page | Current problem | Preserve | Change | Add if justified | UI direction | Priority | Technical risk |
|---|---|---|---|---|---|---|---|
| **Shell / nav** | overflowing top bar; no bell, tokens or search; select-based tools | permission filtering; chunk prefetch on hover | hybrid sidebar + header | Create ▾ menu; unread counts on Inbox items | sidebar 240 px, collapsible to 64 px; header 56 px | P-1 | M (touches every page) |
| **Dashboard** | stats page, alerts below the fold, duplicate KPIs | `/org/dashboard` data, alerts, KPI links | action queue first; 4 KPIs; agenda | filtered deep links | 12-column grid: Needs action (8 col) + Today (4 col); KPI strip; compact search | P-1 | L |
| **Search** (merged) | two UIs; global pool bug; fake AI copy; filter column not responsive | URL contract, server filters, saved/recent searches, bulk actions, unlock | one page; query bar + mode switch (Keywords/JD/Voice); filter rail → drawer ≤980 px; active-filter chips; URL scope | density toggle; result count by scope | 280 px filter rail (collapsible), results list of compact cards (≈96 px tall: avatar, name, headline, 3 facts, top skills, actions on hover/kebab), sticky toolbar | P-1 | **H** (SearchPage refactor) |
| **Candidate card** | ~15 elements; stubs | favourite, select, unlock, links | 3-tier hierarchy (identity / facts / skills); secondary actions in a kebab | real verification badges | card with left checkbox, right action cluster | P-1 | M |
| **Candidate profile** | long single column; PDF dominates; no folder/schedule | unlock flow and privacy rules, notes, similar, AI rerank, video, editor | header summary + tabs (Overview · Resume · Experience · Notes & activity · Similar) + right rail (contact/unlock, applications, quick actions) | Add to folder, Schedule (if applied) | sticky profile header with primary "Message"/"Add to job"; resume in a tab with full-height viewer | P-1 | **H** (unlock and privacy) |
| **Applications** | no URL sync, no sort, bulk flaws, no error state | server pagination, `ats.bulk`, undo concept, match % | URL filters; transition-aware bulk; sticky bulk bar; error state | saved views (Mine / New / Needs action) | DataTable v2 with column sort (if API) and a row hover quick-move | P-1 | **H** |
| **Application detail** | dense two columns; history only stages | `allowedMoves`, optimistic move, stage guards for schedule/offer, AI match | header with stage stepper and primary next-step CTA; tabs (Overview · Interviews · Offers · Activity · Notes) | unified activity feed | stepper uses server stages; reject as a secondary destructive action | P-1 | **H** |
| **Pipeline** | table only, Kanban icon misleads | URL sync, accessible table, server transitions | add a Board view (toggle Table/Board) | per-column counts and WIP | columns per stage, cards draggable only to `transitions[stage]`; keyboard "Move to…" menu as the accessible alternative | P-2 | M |
| **Jobs list** | chips + table OK; no sort/URL/error | chips, filters, columns | URL sync; filter-aware empty; row actions (kebab: edit, duplicate, pause/close) | applications count by stage | table with status pill and owner avatar | P-2 | L |
| **Job form** | hidden fields; broken AI; misleading labels | zod rules, cross-field checks | section form + sticky section nav + sticky footer; all fields; skills as chips; notifications removed from the form | "Preview as candidate" | 2-column on ≥1200 px (form + section nav) | P-1 | M |
| **Job detail** | flat card stack | `availableActions`, `TokenButton` publish, AI sheets | header with status + primary lifecycle action; stats; pipeline mini-board linking to filtered stages | performance metrics (needs API) | — | P-2 | **H** (state machine) |
| **Interviews** | client-filtered feedback tab; no calendar | tabs semantics, server `myFeedbackDue` | URL tabs with counts; Agenda (week) view; scorecard drawer | timezone label | list + calendar toggle | P-2 | M |
| **Interview detail** | actions unconfirmed; feedback order | permission gating, scorecard model | stepper (Scheduled → Feedback → Completed); confirm Mark done; reason on cancel | hide peers' feedback until submitted (API) | — | P-2 | M |
| **Schedule interview sheet** | timezone, panel search | zod, panel permission | grouped fields; member search; timezone chip | — | wide sheet | P-2 | M |
| **Offers list/detail** | missing filters; unconfirmed terminal actions; note mismatch | `ACTIONS`/`BY_STATUS`, self-approval guard, history | status stepper; role-aware primary CTA; required note; confirm decline/expire | search | — | P-3 | **H** (approval) |
| **Messages** | polling; hard-coded cost; no label | token model and idempotency; mobile single-pane | 3-pane (list · thread · candidate context); cost from `wallet.costs`; balance in confirm | unread in nav | — | P-3 | **H** |
| **Bulk Email / WhatsApp / SMS** | stale batch; stubs; no confirm | preview step, per-recipient status | wizard (Recipients → Compose → Review & send); explicit confirm; disable when unconfigured | — | — | P-3 | **H** |
| **Folders** | no rename, no members | create/delete confirm | folder grid + detail drawer listing members | rename (API) | — | P-4 | L |
| **Tasks** | no edit; UTC due bug | toggle with undo, creator delete | list grouped by Overdue / Today / Upcoming; edit sheet | link to candidate | — | P-4 | L |
| **Notifications** | unreachable | mark-read semantics | header popover + full page | — | — | P-1 (as part of the shell) | L |
| **Reports** (+ Analytics) | desync, ARIA, raw enums | 5 report types, server export, IST | URL-bound filters with an "Apply"; Overview tab absorbs Analytics; readable feature names | — | — | P-4 | L |
| **Tokens** | unsigned ledger; admin wording | wallet data | balance card + price list + signed ledger | "Request tokens" | — | P-4 | L |
| **Profile / settings** | split prefs | profile, password | Settings with tabs (Profile · Notifications · Security) | — | — | P-4 | L |
| **AI / Audit / Organisation** | low value | data | move under Account / Settings | — | — | P-5 | L |

**Page dependencies**
- Shell → all pages.
- `DataTable` v2 → Applications, Jobs, Interviews, Offers, Tokens, Audit.
- `Dialog` v2 → every confirm and token spend.
- Candidate card → Search, Folders, Similar.
- Stage stepper → Application detail, Pipeline board.

---

## 29. Proposed Navigation Architecture

```
HEADER (56px): [≡] [Clyptus Hiring]   [🔍 Search candidates or jobs…  Ctrl K]        [＋ Create ▾] [🪙 1,240] [🔔 3] [Avatar ▾]
                                                                                    Create ▾: Job · Interview · Offer · Task
                                                                                    Avatar ▾: Profile & settings · Notifications prefs · AI usage · Audit log · Organisation · Sign out
SIDEBAR (240px ↔ 64px rail):
  Home
  TALENT        Search candidates · Folders · Saved searches
  HIRING        Jobs · Applications (badge: needs action) · Interviews (badge: feedback due) · Offers (badge: awaiting)
  INBOX         Messages (badge: unread) · Tasks (badge: overdue) · Notifications (badge)
  INSIGHTS      Reports · Tokens
```

- **Badges**: notifications and tokens are already in `me`. Other counts come from `GET /org/dashboard` alerts or need new count fields (NEEDS VALIDATION).
- **Active state**: prefix match on the route section (fixes detail pages lighting nothing). `aria-current="page"`.
- **Mobile (<981 px)**: the sidebar becomes a drawer (re-use `OrgShell.tsx:438-448`). The header keeps search as an icon button.
- **Per-page `document.title`**: "{Page} · {Org} · Clyptus Hiring".
- **Report links** move out of the Jobs/Interviews/Offers dropdowns into the Reports page tabs. Each list page gets a "View report" secondary link.

---

## 30. Proposed Design System Strategy

1. **One token layer for both portals**: extend `styles/variables.css`.
   - **Brand**: `--brand-500 #E8630A` (logo, highlights), `--brand-600 #CF5400` (hover), `--brand-700 #BC4B00` (**filled buttons and links with white text**, the existing `--color-action`, which needs contrast verification).
   - **Neutrals**: choose one ramp. Either the warm set (`#FAF7F2 / #FFFDF9 / #E5D9CF / #62564E / #171614`) or slate (as in the candidate portal), not both. The recruiter is an all-day tool: recommend a **near-neutral warm-grey** ramp with white surfaces for tables, keeping warmth only in the background.
   - **Semantic**: success `#1D7D4D`, danger `#B63A2D`, warning `#855517`, info `#2563EB`, each with a `-soft` variant (already partly defined).
   - **Stage colours** as tokens: `--stage-applied` … `--stage-withdrawn`, consumed by `STATUS_TONE` and charts. This fixes the index-coloured funnel.
2. **Remap Tailwind, don't fight it.**
   - Set `theme.colors.primary` to the CSS variables and **replace `indigo-*` in `ui.tsx`** (82 usages) with `primary-*`.
   - Remove the global `borderRadius lg/xl/2xl = 16px` override (`tailwind.config.ts:8`). Define a radius scale instead: controls 8 px, cards 12 px, sheets 16 px.
3. **Retire `recruiter.css` progressively.** Migrate `r-*` classes to kit components. Delete the `!important` font forcing and the element selectors under `.recruiter-workspace`. Ban inline `style={{}}` for colour and spacing (a lint rule).
4. **Typography**
   - Inter only for UI. Fraunces only for the wordmark (or drop it). Remove the DM Sans load if unused.
   - Scale: 12 / 13 / 14 (body) / 16 / 20 / 24.
   - Line-height 1.45. Minimum 12 px for metadata.
5. **Spacing**: 4 px base (4, 8, 12, 16, 20, 24, 32, 40). Table cell padding 12×16 (comfortable) or 8×12 (compact).
6. **Elevation**: border-first, shadow only on overlays (`--shadow-card` already defined in candidate.css).
7. **Breakpoints**: one set for CSS and Tailwind (`641 / 981 / 1200 / 1440`). Drop the 780/960 ad-hoc queries.
8. **Candidate portal compatibility**: candidate.css already maps to `--color-*` (`candidate.css:128-138`) but defines two more oranges (`#F97316`, `#FF5314`). Consolidate them on `--brand-*` so both portals share one orange.

---

## 31. Shared Component Reuse Strategy

| Build once (kit v2) | Replaces | Used by |
|---|---|---|
| `AppShell` (Sidebar, Header, CreateMenu, NotificationsPopover, TokenChip) | `RecruiterNav`, `Topbar`, `Sidebar` | all |
| `Dialog` / `ConfirmDialog` (focus trap, labelledby) + `TokenConfirm` | `Modal`, `Sheet` internals, `window.confirm` ×3, `CommentModal` shell | all confirms, token spends |
| `Drawer` (Sheet v2) with a dirty-check prop | `Sheet` | editors, bulk sheets |
| `DataTable` v2 (error, sort, sticky header, density, keyboard rows, mobile selection) | `DataTable`, `.r-table-scroll` tables | Applications, Jobs, Interviews, Offers, Tokens, Audit, Reports, Pipeline |
| `FilterBar` / `FilterRail` / `FilterDrawer` / `ActiveFilterChips` + `useUrlFilters()` hook | ad-hoc filters, local state | lists, search |
| `StageBadge`, `StageStepper`, `StageMoveMenu` (driven by server transitions) | duplicate move/reject code | Applications, Pipeline, Board |
| `ReasonDialog` (required/optional + maxLength from config) | 3 reject dialogs, send-back dialogs | Applications, Pipeline, Jobs, Offers |
| `CandidateCard` (compact/full) | `ProfileCard`, `CompactProfileCard` | Search, Folders, Similar |
| `EmptyState` / `ErrorState` / `QueryBoundary` | `QueryError`, `EmptyState`, missing error paths | all |
| `Tabs` v2 (arrow keys, URL binding option) | 4 tab implementations | all |
| `Combobox` / `MultiSelect` (accessible) | `LanguageSelector`, datalists | search, job form skills |
| `Composer` | message textarea, bulk composers | Messages, Email |

**Preserve the data contracts**: each new component accepts the existing API shapes (`Page<T>`, `allowedMoves`, `transitions`, `Wallet`, `Me`). Move business logic into hooks (`useCandidateSearch`, `useFolders`, `useUnlock`, `useStageMove`, `useOfferActions`) **before** the restyle.

---

## 32. Prioritized UI/UX Problems (Findings Register)

**Format**: ID · Page · Severity · Confidence · Evidence · Problem / impact · Recommendation · Scope. Evidence is VERIFIED FROM CODE unless marked.

### P0 — Critical (2)

| ID | Page | Conf | Evidence | Problem / impact | Recommendation | Scope |
|---|---|---|---|---|---|---|
| **RP-001** | Search results, Profile | High | `SearchPage.tsx:237-255, 455-471`; `ProfilePage.tsx:200-204, 356-367`; `ResumeSection.tsx:168-171` | The 2-token contact/resume unlock is spent **with no confirmation** in every location. AI (5) and video (1) do confirm, via `window.confirm`. The cost is a hard-coded string, not the server `unlockCost` (`types.ts:78`). Users spend org money by accident. | Route every spend through one `TokenConfirm` that shows cost, balance and the one-time/org-wide scope. Read the cost from the server. | FE |
| **RP-002** | Search → Bulk Email | Medium (INFERRED / NEEDS VALIDATION) | `BulkEmailSheet.tsx:91-127` (restores `d.batchId` from the non-user-scoped key `clyptus_email_draft` (`:93`), loads the old server batch and jumps to step 2, ignoring the current `candidateIds`); no send confirmation (`:812-820`); `stopRef` never set (`:89, 251-254`) | A recruiter may send an earlier campaign batch to the wrong recipients (privacy, reputation), with no way to stop the loop. | Key the draft per user and per selection; never auto-restore a server batch; confirm before send; add Stop. | FE |

### P1 — High (22)

| ID | Page | Conf | Evidence | Problem / impact | Recommendation | Scope |
|---|---|---|---|---|---|---|
| RP-003 | Job form | High | `jobs.tsx:259-283, 462-471`; no route in `money.controller.ts:117-158`; `ai.service.ts:423-462` unused | "Generate by AI" calls a nonexistent endpoint and always fails. If wired, it would spend 10 tokens with no cost shown, no `ai.use` gate and no overwrite confirmation. | Add the route (API) or remove the button. Use `TokenButton`, gate on `ai.use`, and preview before applying. | API + FE |
| RP-004 | Applications | High | `applications.tsx:170-181` (`reason.trim() || undefined`); `applications.service.ts:432-437`; `schema.prisma:441` | Bulk reject without a reason fails for every item (server default requires one). | Required reason in the UI driven by the org setting; maxLength 500. | FE |
| RP-005 | Job detail | High | `jobs.tsx:750-767`; `jobs.service.ts:201` | "Send back" note is optional in the UI, required by the server, so approvers hit an error. (This path is admin-facing; recruiters see the outcome.) | Required note, maxLength 500. | FE |
| RP-006 | Offer detail | High | `offers.tsx:497-506`; `offers.service.ts:166` | Same mismatch for offer send-back. | Same. | FE |
| RP-007 | Applications | High | `applications.tsx:73, 80-95`; `org-workflows.ts:86-95`; `applications.service.ts:526-543` | Undo toasts "Reverted" without checking `failed[]`. Many reverse moves are illegal; rows selected on other pages are skipped. | Check `failed`; offer undo only for reversible moves; report partial results. | FE |
| RP-008 | Applications | High | `applications.tsx:57-62, 107-114` | Selection persists across pages and filters (hidden rows get acted on). The bulk "Move to" lists all 8 stages regardless of transitions. | Clear or show the hidden selection count; restrict targets to the intersection of transitions. | FE |
| RP-009 | Job form | High | `jobs.tsx:201-230` vs `363-506`, `677-700`; `jobs.tsx:321-330`; `jobs.service.ts:46-67` | 7 schema fields are not editable. Optional values cannot be cleared. A hidden invalid value can block submit invisibly. | Expose every field; send `null` to clear (API must accept null). | FE + API |
| RP-010 | Most list and detail pages | High | `DataTable.tsx:131`; `applications.tsx:277`; `jobs.tsx:343, 596`; `interviews.tsx:454`; `offers.tsx:385`; `insights.tsx:160`; `tokens.tsx:93`; `settings.tsx:346`; `engagement.tsx:308, 468` | Failed queries look like "no data", or show a skeleton forever. Users cannot tell an outage or permission problem from an empty state. | `DataTable` `error` prop; `QueryBoundary` for detail pages with 403/404 messages. | FE |
| RP-011 | Search results | High | `AdvancedSearchPage.tsx:35-45`; `SearchPage.tsx:290-291, 450, 1533-1535, 1562-1565` | After any advanced-form search, the Global talent pool is disabled (defaults in the URL count as unsupported) and shows "Searching…" forever. | Ignore default-valued params; show a clear "these filters don't apply" state instead of a spinner. | FE |
| RP-012 | Profile | High | `ProfilePage.tsx:356`; `ResumeSection.tsx:151-153` | The unlock CTA renders only when `hasResume`, so contacts of candidates without a resume can never be unlocked. | Decouple the contact unlock from the resume presence (confirm the server allows it). | FE (+ API check) |
| RP-013 | Search cards | High | `display.tsx:142-145, 643`; `types.ts:28-29` | The phone always shows "Not shared" and verification is always "unverified", whatever the data says. Recruiters see misleading data. | Bind to the real fields, or hide. | FE |
| RP-014 | Search | High | `AdvancedSearchPage.tsx:343, 418-420, 559`; `SearchPage.tsx:708, 796-803`; `search-tools.ts:295-411`; `VoiceSearch.tsx:279-286` | "AI-powered" labels front a regex with 35 skills and 17 cities. The JD "Search Candidates" button only extracts. Misleading product claims. | Rename ("Smart extract") or integrate real AI (product decision). Accurate button labels. | UI |
| RP-015 | WhatsApp, SMS sheets | High | `WhatsAppCampaignSheet.tsx:568-574, 886-887, 910-927`; `SmsDrawer.tsx:314-358` | "Save draft" is a toast-only stub, yet the banners promise preserved drafts. Send stays enabled when the provider is not configured. No send confirmation. | Disable when unconfigured; remove or implement drafts; confirm before send. | FE |
| RP-016 | Shell | High | `OrgShell.tsx:329-347, 450`; `RecruiterNav.tsx` (no bell/chip); `nav.ts` (no Notifications item) | Recruiters have no notifications entry or unread badge and no token balance. Candidate replies and approvals go unnoticed. | Header bell + popover + token chip (data already in `me`). | UI |
| RP-017 | Messages | High | `candidate-recruiter-messages.controller.ts:85-110`; `engagement.tsx:62, 64`; `realtime.ts:4` | Candidate replies emit no socket event; the UI relies on 10 s polling. | Emit `message.created` / `notification.created` on reply (API); drop the duplicate polls. | API + FE |
| RP-018 | Messages | Med-High | `engagement.tsx:69, 77-78`; `engagement.service.ts:228, 319-322` | A false "Start · 2 tokens" prompt and confirm appear when the recruiter's earlier message isn't in the loaded window. Users hesitate or abandon; the server would charge 0. | Return `isOpened`/`openingCost` from the thread API, or compute it from the full thread metadata. | API + FE |
| RP-019 | Interviews | High | `interviews.tsx:80-81, 94-99, 123` | "Awaiting my feedback" filters on the client after server paging and drops pagination, so due items beyond page 1 are invisible. | Server-side `feedbackDue=true` filter (API), or fetch until filled; keep pagination. | API + FE |
| RP-020 | Interview reschedule | Med-High | `interviews.tsx:260`; `interviews.service.ts:44, 189` | Reschedule always sends the full panel, so a scheduler without `interviews.assign_interviewer` gets a 403 when other panelists exist. | Send `interviewerIds` only when changed. | FE |
| RP-021 | Advanced search | High | `AdvancedSearchPage.tsx:350, 564, 576` vs `recruiter.css:1415-1417, 1431, 2123-2125` | Inline grid styles override the media queries; the 340 px column never collapses on tablet or phone. | Move layout to CSS or components. | UI |
| RP-022 | All dialogs | High | `ui.tsx:336-369`; `CommentModal.tsx:109-113`; `window.confirm` at `ProfilePage.tsx:581`, `RecruiterVideoProfilePanel.tsx:329`, `SearchPage.tsx:1929` | No focus trap, initial focus or focus return, and no `aria-labelledby`. Keyboard and screen-reader users lose context (a serious accessibility issue). | `Dialog` v2 primitive. | UI |
| RP-023 | `TokenButton` | Medium (INFERRED) | `ui.tsx:296-305`; `session.ts:57-65` | If the wallet query is disabled (permission revoked) or fails, `short` and `needsConfirm` are falsy, so spends proceed **without** an affordability check or confirmation. | Treat an unknown wallet as "confirm required". | FE |
| RP-024 | Interviews (backend) | High | `interviews.service.ts:165-170, 198-199, 203-212` | Candidates are never notified of schedule, reschedule or cancel; cancel and no-show notify no one. | Candidate email/notification (API). The UI should state who will be notified. | API |

### P2 — Medium (37)

| ID | Page | Evidence | Problem | Recommendation |
|---|---|---|---|---|
| RP-025 | Whole portal | `ui.tsx:20, 43, 59, 427, 466, 490`; `recruiter.css:7-13, 109-136` | Two visual systems (indigo kit vs orange recruiter CSS) in one shell | Single token layer (§30) |
| RP-026 | Nav | `RecruiterNav.tsx:75-84, 190-204`; `recruiter.css:606-640, 754-764` | Nav wraps; no mobile drawer; "More tools" `<select>` navigates on change and never shows the current page | Hybrid shell (§29) |
| RP-027 | Nav | `RecruiterNav.tsx:96-120`; `nav.ts:110-160` | Messages duplicated as "Message queries"; reports in 3 places; daily tools hidden | IA (§29) |
| RP-028 | Nav | `RecruiterNav.tsx:206-243` | Avatar menu: mouseleave-only close, no ARIA, inline styles; sticks open on touch | Kit menu |
| RP-029 | Search | `AdvancedSearchPage.tsx:21-30`; `SearchPage.tsx:715-1475, 1282-1288, 1350` | Two divergent search UIs; form unreachable from results; different filter sets | Merge (§10) |
| RP-030 | Search, Profile | `SearchPage.tsx:425`; `ProfilePage.tsx:222-228` | Scope not in the URL; back-link keeps only `search` | URL scope; preserve the full query |
| RP-031 | Search | `SearchPage.tsx:455-471, 1572` | Global unlock doesn't invalidate tokens/me; one shared pending state disables every card | Per-card pending; invalidate the wallet |
| RP-032 | Applications, Jobs | `applications.tsx:52-61`; `jobs.tsx:94-99` | Filters and page not URL-synced | `useUrlFilters` |
| RP-033 | Pipeline | `jobs.tsx:656-662`; `pipeline.tsx:88-94, 231-247` | No Kanban (misleading icon); a select move fires immediately with no confirm or undo | Board view + undo toast |
| RP-034 | Pipeline | `pipeline.tsx:297`; `hiring/dto.ts:153` | Reason maxLength 2000 vs server 500 | Shared `ReasonDialog` |
| RP-035 | Application detail | `applications.tsx:313-324`; `applications.service.ts:438-446` | HIRED offered without an accepted offer; WITHDRAWN styled primary with no confirm | Disable with a hint; destructive styling and confirm |
| RP-036 | Application detail | `applications.tsx:337-349` | Assignee can't be cleared; options list all roles (admin-facing) | Allow unassign (API); filter roles |
| RP-037 | Job form | `jobs.tsx:246-257, 388-406` | "Notify me" checkbox silently edits **global** preferences; checked state mismatched | Remove from the form; link to settings |
| RP-038 | Job form | `jobs.tsx:413-457, 208-209` | "Experience \*" marked but optional; "Search job title" placeholder; Fresher highlight bug | Fix labels and state |
| RP-039 | Applications (API) | `applications.service.ts:67-75` vs `136-147` | List search fails on full names | Tokenised search |
| RP-040 | Dashboard | `dashboard-recruiter.tsx:70-78, 104-110, 140-156, 248-304` | Alerts below the fold; unfiltered KPI links; paused counted as active; duplicate offers KPI; funnel coloured by index | §9 hierarchy |
| RP-041 | Interviews | `interviews.service.ts:126, 129-133, 218` | Scorecard form shown before start; peers' feedback visible before submission | Gate by start time; product decision on visibility |
| RP-042 | Several | `interviews.tsx:480-485`; `offers.tsx:337-342`; `engagement.tsx:460`; `SearchPage.tsx:1971-1979`; `jobs.tsx:575-583, 622` | Irreversible or destructive actions without confirm: Mark done, offer decline/expire, task delete, saved-search delete, pause, duplicate | Confirm or undo pattern |
| RP-043 | Offers | `offers.tsx:96-104`; `offers.service.ts:42-48` | No Expired/Withdrawn chips; no search UI | Add both |
| RP-044 | Interviews, Tasks | `format.ts:10-11`; `schema.prisma:425`; `engagement.tsx:486` | No year or timezone on times; member timezone ignored; task due at UTC midnight shows "Overdue" early | TZ-aware formatting; end-of-day due |
| RP-045 | DataTable pages | `DataTable.tsx:90-95, 114-129` | Mobile cards not keyboard-reachable; no mobile bulk; weak focus style | `DataTable` v2 |
| RP-046 | Many | §22 list | Unlabelled form controls | Labels / `aria-label` |
| RP-047 | Reports, Search, Profile | `ReportsPage.tsx:113-123`; `SearchPage.tsx:716-731`; `ProfilePage.tsx:534-547` | Custom tabs without ARIA | `Tabs` v2 |
| RP-048 | Reports | `ReportsPage.tsx:38-43, 58-66, 79` | Export uses applied URL filters, not visible inputs; inputs desync from nav links | Bind inputs to the URL; explicit Apply |
| RP-049 | Search results | `recruiter.css:233-237, 645-648, 663, 702-715` | Filter column stays fixed 641–980 px; drawer only ≤640 px | Drawer ≤980 px |
| RP-050 | Messages, Search, Apps, Jobs | `engagement.tsx:78` (+6); `SearchPage.tsx:254, 464`; `applications.tsx:332`; `jobs.tsx:737, 740`; `org-workflows.ts:11-18` | Hard-coded token costs (2/5/10) duplicate server `TOKEN_COSTS` / `wallet.costs` | Read from the wallet |
| RP-051 | Folders | `FoldersPage.tsx:21, 93-112`; `recruiter.controller.ts:212-243` | No rename; no in-page members; over-invalidation | Rename API; members drawer |
| RP-052 | Search cards | `display.tsx:388, 393, 532` | `#similar` anchor targets nothing; full-page reloads | SPA links; anchor id |
| RP-053 | Offers, Pipeline | `offers.tsx:374-377`; `pipeline.tsx:73-77`; `applications.tsx:223-227`; `realtime.ts:16-17` | Cache gaps: offer accept doesn't refresh the pipeline; moves don't refresh job counts | Invalidate `qk.pipeline` / `qk.jobs` |
| RP-054 | Search | `SearchPage.tsx` (2,074 lines); `AdvancedSearchPage.tsx` (1,153); duplicate review UI `:443-553` / `:813-923` | Monolithic, duplicated logic makes the redesign risky | Extract hooks and components first |
| RP-055 | Recruiter components | ~530 `style={{` (§7.3) | Inline styles and hex block theming and responsiveness | Lint ban; migrate |
| RP-056 | Tooling | `.github/workflows/ci.yml` (frontend job: `npm ci`, typecheck, build only); `frontend/package.json` (no lint, no Playwright dependency) | Frontend unit tests not run in CI; no lint; the e2e spec can't run as configured | Add `vitest` and lint to CI; Playwright setup |
| RP-057 | Profile editor | `ProfileEditor.tsx:314-330`; `ui.tsx:337, 341` | Escape or backdrop discards edits silently | Dirty-check prompt |
| RP-058 | CommentModal | `CommentModal.tsx:226-311` | Fetch error shows "No comments recorded yet" | Error state |
| RP-059 | Video panel | `RecruiterVideoProfilePanel.tsx:268-285, 349-352, 399` | Bypasses the API layer (raw fetch, token from storage); full blob download; no retry | Route through `apiClient`; stream |
| RP-060 | Backend endpoints | `team.controller.ts:41-44`; `workspace.controller.ts:72-73` | `members/options` and `GET settings` lack permission decorators (**SECURITY REVIEW REQUIRED**) | Add `@OrgPerms` or confirm intent |
| RP-061 | Buttons | `recruiter.css:109-112`; `variables.css:18` | White on `#cf5400` ≈ 4.3:1 (INFERRED, not tool-measured): possible AA failure | Use `--color-action #bc4b00`; verify with a tool |

### P3 — Low (15)

| ID | Page | Evidence | Problem |
|---|---|---|---|
| RP-062 | Jobs, Applications | `jobs.tsx:170-177`; `applications.tsx:151` | Empty states ignore active filters |
| RP-063 | Pickers | `ApplicationActionPage.tsx:66-72, 79-93` | Raw enum stage names; identical button names; no stage per row; open offer not flagged |
| RP-064 | Search | `AdvancedSearchPage.tsx:6, 47-48, 105, 145, 286`; `SearchPage.tsx:292, 298, 305, 410-424` | Dead code (unused vars, write-only recents, never-set errors) |
| RP-065 | Search, Jobs | `AdvancedSearchPage.tsx:346-348, 616, 651`; `SearchPage.tsx:1232`; `jobs.tsx:377-382` | Placeholders and hard-coding: "India ▾" span, one industry chip, 8 cities, experience capped at 29, "Schedule job post" note |
| RP-066 | Search CSS | `SearchPage.tsx:698-699`; `recruiter.css:1196/2169, 1233-1238/2172-2177` | Duplicate datalist ids; duplicate conflicting CSS rules |
| RP-067 | Tokens | `tokens.tsx:251, 130, 163-167` | Unsigned ledger amounts; single-tab bar; admin wording |
| RP-068 | Reports | `ReportsPage.tsx:158-180`; `reports.service.ts:37-38` | Raw enum feature filter; 366-day cap not shown |
| RP-069 | Profile settings | `settings.tsx:385, 390` | Password rules: length only (hint says letters and numbers); no confirm field |
| RP-070 | Notifications | `engagement.tsx:318-354`; `org-events.service.ts:14-16` | Preferences buried; `message.reply` not mutable |
| RP-071 | Dashboard, Profile | `dashboard-recruiter.tsx:116`; `ProfilePage.tsx:211-216` | "Welcome back, undefined" flash; plain-text loading |
| RP-072 | Search history | `search-tools.ts:213-215`; `SearchHistory.tsx:54` | New `run` per click → duplicate recent-search records (Medium) |
| RP-073 | Offers | `offers.tsx:155-162, 202-207` | Clearing dates ignored; salary 0 allowed but the error says "positive"; no date sanity checks |
| RP-074 | Jobs, Forbidden | `jobs.tsx:118, 629, 657`; `OrgPortal.tsx:67-69` | `<Link><Button>` invalid nesting |
| RP-075 | More tools pages | `settings.tsx:77, 120, 174-202`; `insights.tsx:68-131, 244-282` | Organisation, Audit and Analytics are low value for recruiters as top-level tools |
| RP-076 | AI tools | `insights.tsx:169-171` | Org-wide AI toggle has no confirmation (admin-only; recruiters can't hold `ai.govern`) |

**Totals**: P0 2 · P1 22 · P2 37 · P3 15 = **76**.

---

## 33. Redesign Implementation Roadmap

### Phase 0 — Safety fixes before the redesign (recommended)

- **P0**: RP-001, RP-002.
- **Validation parity**: RP-004, RP-005, RP-006, RP-007, RP-008.
- **Functional defects**: RP-011, RP-012, RP-019, RP-020, RP-023.
- **AI generate**: RP-003 (fix or hide).
- **Error states**: RP-010.

These are small frontend changes, plus API changes for RP-003, RP-019 (optional) and RP-009 (null handling). They stop the redesign from carrying broken behaviour forward.

### Phase 1 — Design foundations

1. Tokens (§30), the Tailwind remap, and removal of the radius override.
2. Kit v2: Dialog/TokenConfirm, Drawer, DataTable v2, Tabs v2, FilterBar/Rail/Drawer + `useUrlFilters`, ReasonDialog, Stage components, Combobox, QueryBoundary/ErrorState.
3. `AppShell`: hybrid sidebar + header, notifications popover, token chip, Create menu, per-page titles, mobile drawer.
4. Responsive foundation: one breakpoint set; a container and grid utility.

**Dependency**: everything else builds on this. **Risk**: M. The shell touches every route; keep `Guard` and the nav permission filtering intact.

### Phase 2 — Core recruitment workflows

Order by usage × impact × dependency:

1. **Dashboard**: low risk, high visibility; proves the kit.
2. **Applications list + detail**: high use. Depends on DataTable v2, Stage components, ReasonDialog.
3. **Search (merged) + candidate card**: highest effort and risk. First extract `useCandidateSearch`, `useFolders` and `useUnlock` from `SearchPage`.
4. **Candidate profile**: tabs; preserve the unlock/privacy logic.
5. **Jobs list + job form + job detail**: section form; preserve `availableActions`.
6. **Pipeline**: add the Board view.

### Phase 3 — Hiring operations

Interviews (agenda, scorecard drawer) → Offers (stepper, role-aware CTA) → Messages (3-pane) → Bulk Email/WhatsApp/SMS wizard. AI interviews: design a placeholder slot only, until a backend exists.

### Phase 4 — Supporting tools

Folders, Tasks, Reports (+ Analytics merge), Tokens, Settings (Profile + Notifications), AI usage, Audit and Organisation under Account.

### Phase 5 — Quality verification

Visual regression, functional regression, accessibility (axe + keyboard), responsive matrix, routing and deep links, permission matrix per role, API contract compatibility, and the production build (§34).

### Cross-cutting risks

| Risk | Mitigation |
|---|---|
| Token-spend regressions | Contract tests on every token path |
| Permission regressions | Role matrix tests using `ROLE_DEFAULTS` |
| URL contract changes in search | Keep `search-tools.ts` field names; write a URL-compat test |
| Global-pool masking and privacy | Snapshot of locked vs unlocked DOM |
| Scope creep into the backend | Track API items separately (§27) |

---

## 34. Regression Testing Requirements

### Existing verification inventory

| Tool | Present? | Detail |
|---|---|---|
| Unit/component tests (Vitest + Testing Library + jsdom) | Yes | 45 test files in `frontend/src`. 9 in the org portal: `lib/multi-tab-auth`, `pages/org-super-admin`, `pages/roles-permissions`, `pages/support`, `pages/team`, `recruiter/career`, `recruiter/recruiter`, `recruiter/ResumeSection`, `recruiter/workspace` |
| E2E | 1 spec, `frontend/e2e/candidate-onboarding.spec.ts` (candidate portal) | No Playwright dependency or config in `frontend/package.json`, so it cannot run as configured (INFERRED) |
| Storybook | No | — |
| Accessibility tests | No | — |
| Visual regression | No | — |
| TypeScript check | Yes | `npm run typecheck` (`tsc --noEmit`) |
| Lint | **No** | No eslint config or script |
| Build | Yes | `npm run build` (`tsc && vite build`); **not run in this audit** because it writes `dist/` |
| CI | `.github/workflows/ci.yml` | Frontend job runs `npm ci`, `typecheck`, `build` only. **Vitest is not run in CI** |

### Required coverage for the redesign

1. **Permission matrix**: render the shell and each page for Recruiter default, Recruiter + `jobs.publish` + `offers.send`, Org Admin, and Org Super Admin. Assert the visible nav items, route guards (`Forbidden`) and action buttons.
2. **Token flows**: unlock (search and profile), message start, AI match/similar/improve/questions, video unlock, job publish. Assert a confirm is shown, the cost comes from the server, single flight, and tokens/me are invalidated.
3. **Stage transitions**: allowed moves render only from the server `allowedMoves`/`transitions`; reject requires a reason when the setting is on; bulk partial failures are reported; undo honesty.
4. **Jobs state machine**: `availableActions` for each status × permission.
5. **Offers state machine**: `BY_STATUS` × permission × creator guard.
6. **Interviews**: feedback-due tab pagination; reschedule payload; panel permission.
7. **Search URL contract**: form → URL → results round-trip; global-supported filters; back-link preservation.
8. **Error and empty states**: mocked 403/404/500 for every list and detail page.
9. **Accessibility**: axe on each page; keyboard paths (nav, dialogs with focus trap, tables, tabs, filter drawer).
10. **Responsive**: Playwright screenshots at 375, 768, 1024, 1280, 1440 px for Dashboard, Search, Profile, Applications, Job form, Messages.
11. **Visual regression**: per-page baseline after Phase 1.
12. **Build**: `typecheck` + `build` + bundle size budget (profile route with react-pdf).

---

## 35. Verification Limitations

| Activity | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` (frontend) | **Exit 0**: no type errors. *VERIFIED BY SAFE TEST* |
| `npx vitest run src/portals/org` | **9 test files passed, 55 tests passed, exit 0**. *VERIFIED BY SAFE TEST*. Vitest may write its cache under `node_modules/.vite` (gitignored); no repository files changed (`git status` clean after the run) |
| `npm run build` | **Not run**: it writes `frontend/dist` |
| Backend tests | Not run (they need a database) |
| Browser / dev server / screenshots | **Not performed**. All layout, responsive, contrast and visual findings are static code readings |
| API calls | None made. Server behaviour is inferred from controllers and services |
| Contrast ratios | Estimated by calculation from hex values, not tool-measured |
| Server-side KPI semantics (funnel scope, "7-day" interviews) | NOT VERIFIED |
| RP-002 (bulk email stale batch) | Code path verified; real-world trigger frequency NEEDS VALIDATION |
| RP-018, RP-020, RP-023, RP-072 | Logic verified; runtime confirmation recommended |
| Screenshots | Observed only as described in the brief; their exact pixel states were not available to compare |

Secrets and personal data: none are reproduced. The repository's demo credentials in `docs/org-portal/README.md` and `.env` files were deliberately not copied.

---

## 36. Final Recommendations

1. **Fix workflow safety first (Phase 0).** Token confirmation, validation parity, the global-pool bug, the unlock gating, error states and the AI generate route. They are cheap and they remove the highest user risk.
2. **Adopt the hybrid shell.** Restore the notifications bell and token visibility for recruiters, and promote Messages and Tasks.
3. **Unify the design system on one token layer** shared with the candidate portal. Re-theme `ui.tsx` (indigo → brand) to re-skin about 15 pages at once. Retire `recruiter.css` progressively.
4. **Refactor Search before restyling it.** Merge the two search UIs, extract hooks, and remove inline styles.
5. **Turn the dashboard into a work queue.** Needs action, today's agenda, and 4 filtered KPIs.
6. **Add a Kanban board and an interview agenda** using existing endpoints. These are the biggest perceived-maturity gains that need no backend work.
7. **Keep all business rules server-driven**: `allowedMoves`, `transitions`, `availableActions`, `BY_STATUS`, `wallet.costs`. The redesign must consume them, never re-encode them.
8. **Raise these backend items with the API team now**: AI generate route, candidate interview notifications, reply socket events, feedback-due filter, null-clearing on job PATCH, folder rename, unguarded endpoints review.
9. **Put tests in CI** (vitest, lint, Playwright with a permission matrix) before Phase 2.

---

## HANDOFF TO CHATGPT — RECRUITER UI REDESIGN

### A. All Existing Recruiter Pages

**Shell routes (26 pages)**

| Page | Route |
|---|---|
| Dashboard | `/org` |
| Candidate Search (form) | `/org/candidates` |
| Candidate Search (results) | `/org/candidates?results=1&…` |
| Candidate Profile | `/org/candidates/:id` |
| Folders | `/org/folders` |
| Reports | `/org/reports?type=usage|inventory|jobs|interviews|offers` |
| Jobs | `/org/jobs` |
| Post Job | `/org/jobs/new` |
| Job Detail | `/org/jobs/:id` |
| Edit Job | `/org/jobs/:id/edit` |
| Job Pipeline (table) | `/org/jobs/:id/pipeline` |
| Applications | `/org/applications` |
| Application Detail | `/org/applications/:id` |
| Schedule Interview (application picker) | `/org/interviews/new` |
| Interviews | `/org/interviews` |
| Interview Detail | `/org/interviews/:id` |
| Create Offer (picker) | `/org/offers/new` |
| Offers | `/org/offers` |
| Offer Detail | `/org/offers/:id` |
| Messages | `/org/messages` |
| Tasks | `/org/tasks` |
| Notifications (no nav entry today) | `/org/notifications` |
| AI tools | `/org/ai` |
| Analytics | `/org/analytics` |
| Audit log | `/org/audit` |
| Tokens | `/org/tokens` |
| Organisation (read-only) | `/org/organisation` |
| My Profile & password | `/org/profile` |

**Auth (3)**: `/org/login`, `/org/accept-invite`, `/org/change-password`.

**Aliases and redirects**: `/org/credits-allocation` (= Tokens), `/org/settings` → `/org/organisation`, unknown → `/org`.

**Overlays** (no route of their own): Schedule/Reschedule Interview, Create/Edit Offer, Reject-with-reason, Bulk Email, WhatsApp campaign, SMS, Comments, Edit candidate profile, Add to job, Add to folder, Save search, Reminder, New task, Notification preferences, Job assignees, AI results, Token confirm.

### B. Current Features by Page (verified in code)

- **Dashboard**
  - greeting; New job;
  - quick candidate search (keywords / location / min experience) with recent and saved searches;
  - server alerts (e.g. interviews awaiting my feedback);
  - KPIs: active jobs, applications, interviews, hires, tokens, offers in progress, open tasks — each a link;
  - hiring funnel bar chart; recent activity.
- **Search form**
  - keywords with Boolean, exclude synonyms and excluded keywords;
  - location + relocation + preferred location; experience; notice; salary;
  - education (UG/PG/PhD); employment (industry, company, exclude, designation);
  - smart insights; additional details (work mode, type, languages, visa, age, has resume);
  - JD tab and Voice tab (browser speech) that extract criteria with a local heuristic — *not* AI;
  - history sidebar; sticky footer.
- **Search results**
  - My candidates / Global talent pool;
  - sort; page size; origin tabs (All/Registered/Sourced);
  - full filter sidebar;
  - profile cards: favourite, comment, similar, resume, LinkedIn;
  - select up to 1,000;
  - bulk: Add/Remove folder, Email campaign, WhatsApp, SMS, Save search;
  - folders and saved-search library;
  - global candidates masked until a 2-token unlock.
- **Candidate profile**
  - identity, facts, contact after unlock (mailto/tel/WhatsApp);
  - summary, skills, employment, education, certifications, IT skills, desired job, applications;
  - PDF resume viewer with zoom/pages/download (after unlock);
  - video profile (1-token unlock);
  - notes; similar candidates (skills / also-viewed, per job) + AI rerank (≤5 tokens);
  - Add to job, reminder (creates a task), copy link, favourite, edit profile;
  - Message (link), Interviews (link).
- **Applications**
  - stage filter, assigned-to-me, search;
  - columns: candidate+headline, job, stage, match %, assignee, updated;
  - bulk move/reject with undo (needs `ats.bulk`).
- **Application detail**
  - move buttons from the server's allowed moves;
  - AI match (5 tokens); assignee (admin-only permission);
  - interviews, offers, stage history, notes;
  - Schedule interview (SHORTLISTED/INTERVIEW), Create offer (INTERVIEW/OFFER).
- **Pipeline**: per-job stage count buttons, name search, page size, table with a per-row "Move to" select, reject reason; fully URL-synced.
- **Jobs**: status chips (All/Active/Drafts/In review/Paused/Closed/Archived), search, created date range.
- **Job form**: job type, expiry, notify checkbox, title, experience, AI generate (currently broken), description, required/preferred skills, location, work mode, salary.
- **Job detail**: lifecycle actions (submit/publish (50 tokens)/approve/send back/pause/resume/close/reopen/archive per permission), edit, duplicate, stage counts, assignees, AI improve description / interview questions (10 tokens).
- **Interviews**: tabs Upcoming / Awaiting my feedback / Past / All; scheduling sheet (title, date-time, duration, mode, link/location, notes, panel); detail with Mark done / Reschedule / No-show / Cancel; scorecard (rating, recommendation, strengths, concerns, notes).
- **Offers**: status chips; create/edit draft (title, salary, currency, joining, expiry, notes); submit → approval (not by the creator) → send → record accepted/declined/expired; withdraw; history timeline.
- **Messages**: conversation list + thread, mobile single-pane; first recruiter message costs 2 tokens once (confirm), follow-ups free; 10 s polling.
- **Tasks**: mine/created, open/done, toggle with undo, delete, create with due date and assignee.
- **Notifications**: all/unread, click to open, mark all read, mute types.
- **Folders**: create, filter, open (→ search), delete with confirm.
- **Reports**: 5 report types, date range (IST), feature filter, summary cards (resume unlocks, tokens debited/refunded/net), table, export PDF/XLSX/CSV.
- **Tokens**: my allocation / used / org balance, price list, my ledger.
- **AI tools**: enabled state, where each tool is, runs and tokens.
- **Analytics**: own performance chart and job table.
- **Audit**: own actions with metadata.
- **Organisation**: read-only.
- **Profile**: name, title, timezone, password.

### C. Top 20 UI/UX Problems (ranked by user impact)

1. Contact/resume unlocks spend 2 tokens with **no confirmation** (RP-001).
2. Bulk email can restore and send a **previous batch** (RP-002, needs validation).
3. Recruiters have **no notifications bell or unread badge and no token balance** in the shell (RP-016).
4. Failed loads look like empty data or **infinite skeletons** (RP-010).
5. Global talent pool **silently disabled with an endless spinner** after an advanced search (RP-011).
6. **Bulk reject fails**: the reason is optional in the UI, required by the server (RP-004).
7. "Awaiting my feedback" **misses items** beyond page 1 (RP-019).
8. **Two clashing visual systems** (indigo vs orange) on every page (RP-025).
9. Overcrowded top nav; key tools in a **native "More tools" select**; no mobile menu (RP-026, RP-027).
10. Job form **can't edit 7 fields or clear values**; AI generate is **broken** (RP-009, RP-003).
11. Bulk undo **claims success on failure**; the selection leaks across pages (RP-007, RP-008).
12. **Two separate search UIs**; the advanced form can't be reopened from results (RP-029).
13. Candidate cards show **fake "Not shared" phone and "unverified" status** (RP-013).
14. "AI-powered" search is **actually a keyword regex** (RP-014).
15. Contact **cannot be unlocked for candidates without a resume** (RP-012).
16. Candidate replies arrive only by **polling**, and the message cost prompt can be **wrong** (RP-017, RP-018).
17. Dialogs have **no focus management**; many **unlabelled controls** (RP-022, RP-046).
18. Advanced search layout **doesn't collapse** on tablet or mobile (RP-021); the filter sidebar is cramped at 641–980 px (RP-049).
19. Dashboard is a stats page: **urgent items below the fold**, unfiltered links, duplicate KPIs (RP-040).
20. List filters and search scope are **not kept in the URL**; back navigation loses context (RP-030, RP-032).

### D. Features That Must Not Be Removed

- **Permission-driven UI**:
  - route guards; nav filtering;
  - every `can()` gate listed in §25.3;
  - Org Super Admin exclusion from recruiter routes;
  - recruiter defaults (no publish or send unless granted; never approve).
- **Token economy**:
  - resume/contact unlock (org-wide, one-time, idempotent single-flight);
  - first-message-costs-2 / follow-ups free with `requestId` idempotency;
  - AI match/similar/improve/questions; video unlock; job publish 50 tokens with `alreadyCharged`.
- **Privacy**:
  - contact and resume rendered only when the server returns them; the locked resume loads no file;
  - global-pool candidates masked with restricted actions.
- **Server-driven workflow rules**:
  - application `allowedMoves`/`transitions`; reject reason; HIRED needs an accepted offer;
  - job `availableActions`; offer `BY_STATUS` and the self-approval guard;
  - interview SCHEDULED-only management; panel permission; feedback eligibility.
- **History and audit**: stage history, offer history, own audit log.
- **Search contract**: URL parameter names in `search-tools.ts`; saved/recent searches (server-side); folder membership; selection up to 1,000.
- **Bulk outreach preview steps** (email/WhatsApp/SMS) and per-recipient status.
- **Reports**: 5 types, server-side export in 3 formats, self-scope enforcement.
- **Undo toasts** (bulk move, task toggle); unsaved-changes guard on the job form; optimistic stage move with rollback.
- **Realtime invalidation** (`/org-realtime`) and the 401 → login handling.

### E. Existing Design System (with evidence)

- **Brand colours** (`frontend/src/styles/variables.css`):

  | Token | Value | Line |
  |---|---|---|
  | primary | `#E8630A` | 2 |
  | primary-hover | `#CF5400` | 3 |
  | action (accessible) | `#BC4B00` | 18 |
  | accent-soft | `rgba(232,99,10,.12)` | 5 |
  | background | `#FAF7F2` | 6 |
  | surface | `#FFFDF9` | 7 |
  | surface-alt | `#F2E9E0` | 8 |
  | border | `#E5D9CF` | 12 |
  | border-strong | `#D7C7B8` | 13 |
  | text | `#171614` | 10 |
  | text-secondary | `#62564E` | 11 |
  | success | `#1D7D4D` | 14 |
  | error | `#B63A2D` | 15 |
  | warning | `#855517` | 23 |

- **The conflicting kit palette**: Tailwind **indigo-600** primary and slate neutrals (`FE/ui/ui.tsx:20-24, 43, 59`).
- **Candidate portal oranges**: `#F97316` (`candidate.css:17`), `#FF5314` (`:34`).
- **Fonts**:
  - Inter (UI, forced in recruiter scope, `recruiter.css:1-4, 15, 20-24`; `--font-sans`, `variables.css:26`);
  - Fraunces 600 20 px wordmark (`recruiter.css:633-639`);
  - DM Sans + Fraunces loaded globally (`globals.css:1`).
- **Type scale (recruiter)**: h1 `clamp(24px,2.5vw,28px)`, h2 18, h3 15, body 14/1.5, small 12 (`recruiter.css:17-49`). Kit: H1 20 px, card title 14 px, labels 12 px, badges 11 px (`ui.tsx:110, 131, 148, 230`).
- **Layout**:
  - content max width 1440 px (`recruiter.css:603-605`; base `max-w-7xl`, `OrgShell.tsx:452`), padding 16/24 px;
  - recruiter top nav padding 12×24, gap 22 (`recruiter.css:606-614`);
  - profile grid `1fr 340px` (`:410-414`); search grid `240px 1fr` (`:233-237`); advanced grid `1fr 340px` inline (`AdvancedSearchPage.tsx:350`).
- **Radii**: Tailwind `lg/xl/2xl` all 16 px (`tailwind.config.ts:8`); recruiter buttons 16, inputs 10, cards 12 (`recruiter.css:96, 157, 201`).
- **Controls**: kit button height 36 px (md) / 32 px (sm) (`ui.tsx:44`); recruiter button padding 10×16.
- **Components**:
  - Button (primary/secondary/ghost/danger/success), Input/Select/Textarea/Field;
  - Card/CardHeader, PageHeader, KpiCard;
  - Badge/StatusBadge (central status→tone map, `ui.tsx:234-269`), TokenCostBadge/TokenButton;
  - Sheet/Modal/ConfirmDialog, Tabs, FilterChips, Pagination, DataTable (desktop table / mobile cards), Avatar, toast with undo;
  - recruiter `r-*` classes (`r-card`, `r-button`, `r-link`, `r-tabs`, `r-searchbar`, `r-filter-panel`, `r-profile-grid`).
- **Icons**: lucide-react. **Charts**: Recharts with inline hex.
- **Breakpoints**: Tailwind `sm 641 · md 981 · lg 1200 · xl 1440` (`tailwind.config.ts:5`); recruiter.css 1200 · 980 · 960 · 780 · 640.

### F. Recommended Navigation Structure

**Hybrid layout.**

- **Header** (56 px):
  - global search (Ctrl/⌘K);
  - **Create ▾** (Job, Interview, Offer, Task);
  - token balance chip;
  - notifications bell with popover;
  - avatar menu: Profile & settings, AI usage, Audit log, Organisation, Sign out.
- **Collapsible left sidebar** (240 px ↔ 64 px rail; drawer below 981 px):
  - **Home**
  - **Talent**: Search candidates, Folders, Saved searches
  - **Hiring**: Jobs, Applications, Interviews, Offers (count badges)
  - **Inbox**: Messages, Tasks, Notifications (unread/overdue badges)
  - **Insights**: Reports (Analytics merged in), Tokens
- Active state by route prefix with `aria-current`.
- Per-page browser titles.

**Why**: the current top bar already overflows, and it lost the bell, tokens and search. The admin sidebar/topbar code already exists to build on. The icon rail preserves width for search results.

### G. Recommended Page Redesign Order

| # | Item | Why at this position |
|---|---|---|
| 0 | Safety fixes (Phase 0, §33) | Must precede the redesign |
| 1 | Design tokens + kit v2 + AppShell | Foundation |
| 2 | Dashboard | High visibility, low risk |
| 3 | Applications list + detail | Daily use; needs DataTable v2 and the stage components |
| 4 | Candidate Search (merge) + candidate card | Highest use; highest risk; refactor first |
| 5 | Candidate Profile | Privacy and token sensitive |
| 6 | Jobs list → Job form (section form) → Job detail | — |
| 7 | Pipeline board view | — |
| 8 | Interviews (agenda, scorecard drawer) | — |
| 9 | Offers | — |
| 10 | Messages | — |
| 11 | Bulk Email / WhatsApp / SMS wizard | — |
| 12 | Folders, Tasks, Notifications page | — |
| 13 | Reports (+ Analytics), Tokens | — |
| 14 | Settings, AI usage, Audit, Organisation | — |

### H. Missing Features

**UI or frontend-only (no backend change)**
- notifications bell and token chip in the shell;
- error states; URL-synced filters;
- Kanban board (existing move API); interview agenda/calendar view;
- offer search + Expired/Withdrawn filters;
- token-spend confirmations; required-reason parity;
- real verification badges (fields exist);
- add to folder and schedule from the profile;
- task edit (PATCH exists); candidate comparison (client-side);
- per-page titles; accessible dialogs, tabs and menus.

**Backend / API (or schema) required**
- AI "generate job content" route;
- null-clearing on job PATCH;
- candidate notifications for interviews;
- socket events for candidate replies;
- server-side "feedback due" filter;
- `isOpened` / opening cost for message threads;
- folder rename;
- note edit/delete and a unified activity log;
- recruiter assignment permission (security review);
- hiding peer feedback until submission;
- job performance metrics;
- nav badge counts (if not in the dashboard payload);
- **AI interview module** (model, invites, sessions, scoring);
- candidate offer self-response;
- rejection templates and emails;
- timed reminders; calendar/ICS sync.

### I. High-Risk Frontend Components (do not replace without comprehensive tests)

| Component | Location |
|---|---|
| `TokenButton` | `FE/ui/ui.tsx:288-323` |
| Unlock flows | `SearchPage.tsx:455-471`; `ProfilePage.tsx:165-204`; `ResumeSection.tsx` |
| `RecruiterVideoProfilePanel` | — |
| Message composer cost/idempotency | `engagement.tsx:77-100` |
| `BulkEmailSheet`, `WhatsAppCampaignSheet`, `SmsDrawer` | — |
| Stage moves | `applications.tsx:229-246`, `104-122`; `pipeline.tsx:56-94` |
| Job `availableActions` | `jobs.tsx:526-616` |
| Offer `ACTIONS` / `BY_STATUS` | `offers.tsx:308-439` |
| Interview schedule/reschedule/feedback | `interviews.tsx:188-365, 403-581` |
| `SearchPage` (URL ↔ draft sync, selection, global/my scopes) | — |
| `search-tools.ts` (URL contract) | — |
| `ProfileEditor` (writable-field whitelist) | — |
| `OrgShell` (session, 401 handling, realtime, forced password change) | — |
| `OrgPortal` (`Guard`, role-switched routes) | — |

### J. Proposed Visual Direction

A calm, **neutral-first enterprise SaaS** look with orange used sparingly as the brand and action colour.

- **Colour**
  - White surfaces on a very light warm-grey canvas.
  - One orange ramp: `#E8630A` for brand and highlights; `#BC4B00` for filled buttons and links with white text, pending contrast verification.
  - Slate-like neutral text: `#171614` / `#62564E`.
  - Semantic green, red and amber for status only.
  - Stage colours as fixed tokens.
- **Density**
  - 14 px body; 40 px table rows (optional 32 px compact); 12–16 px card padding.
  - Fewer, flatter cards; borders instead of shadows; 8 px control radius and 12 px card radius.
- **Hierarchy**
  - One primary action per page (top right); secondary actions as ghost or kebab.
  - Sticky page header and toolbars on long lists.
  - Filter rail plus active-filter chips.
- **Interaction**
  - Subtle 120–160 ms transitions, honouring `prefers-reduced-motion`.
  - Visible 2 px focus rings in the brand action colour.
  - Toasts with undo for reversible actions; explicit confirmation (with cost and balance) for anything that spends tokens or contacts candidates.
- **Typography**: Inter throughout. Fraunces only for the wordmark.

### K. Unknowns and Unverified Assumptions

- Real rendering at each breakpoint and nav wrapping widths (no browser run).
- Server semantics of dashboard KPIs (funnel scope; "Interviews (7 days)").
- Whether the server dedupes recent searches; whether WhatsApp/SMS sends charge tokens.
- Whether the server allows a contact unlock for candidates without a resume.
- The real-world trigger rate of the bulk-email stale-batch path (RP-002).
- Production provider configuration (SMTP, WhatsApp, SMS, Gemini).
- Exact colour-contrast ratios (calculated, not measured).
- Whether the list APIs support server-side sorting (needed for sortable columns).
- Whether any org grants recruiters `jobs.publish` / `offers.send` in practice (this changes which CTAs are common).
- Screenshot pixel states versus the current HEAD (screenshots came only from the brief).

### L. Information Needed Before Design Implementation

1. **Layout model sign-off**: hybrid sidebar + header (recommended) vs keeping a top nav.
2. **Neutral palette choice**: warm (current recruiter) vs slate (candidate portal); a single shared orange ramp across portals.
3. **"AI" positioning in search**: rename the heuristic, or commit to a real AI endpoint (cost and consent implications).
4. **Token UX policy**: always confirm, or confirm above a threshold, for unlocks, messages and AI; show balance in the header.
5. **Default recruiter permissions in practice** (publish, send) → which CTAs are primary.
6. **Pipeline**: is a Kanban board required for v1? Should drag-drop allow REJECTED (needs the reason dialog)?
7. **Interview feedback visibility policy** (hide peers until submitted?).
8. **Scope of bulk WhatsApp/SMS in v1** (providers configured?) and whether drafts are required.
9. **Dashboard content**: confirm the "Needs action" sources and whether nav badge counts can be added to an API.
10. **Analytics vs Reports merge**; whether Audit/Organisation/AI usage move under Account.
11. **Density target** (comfortable vs compact default) and the minimum supported viewport (e.g. 1280 px desktop; tablet support level; mobile = read and act, or full parity?).
12. **Backend backlog acceptance** for the API items in §27 / Handoff H, so designs don't depend on unavailable endpoints.
