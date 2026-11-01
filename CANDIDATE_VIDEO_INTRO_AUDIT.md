# Clyptus Job Portal — Candidate Video Introduction Architecture Audit

**Document Version:** 1.0.0  
**Audit Date:** October 18, 2026  
**Auditor Roles:** Senior Staff Software Architect, Senior NestJS Engineer, DevOps Engineer, Security Reviewer  
**Scope:** Read-Only Repository & Infrastructure Audit for Feature A (5-Minute Candidate Video Introduction with AI Transcription, Structured Report, and Secure Recruiter Playback) and Feature B (Real-Time AI Interview Separation)  
**Target Repository:** `Clyptus-software-solutions-job-portal`  

---

## 1. Executive Summary

This architecture audit evaluates the Clyptus Job Portal repository to establish an evidence-based roadmap for implementing a **five-minute candidate video introduction with AI transcription, structured recruiter-friendly AI reporting, and secure recruiter playback** under the lowest viable operating cost.

### Key Audit Findings

1. **Partially Implemented Video Profile Subsystem:**  
   A video profile module already exists in `backend/src/modules/candidate/video-profile/` alongside a frontend section in `frontend/src/portals/candidate/pages/workspace/profile/sections/VideoProfileSection.tsx` and recruiter player in `frontend/src/portals/org/recruiter/RecruiterVideoProfilePanel.tsx`. However, the current code constrains video duration to **30 seconds – 180 seconds (3 minutes)** (`backend/src/modules/candidate/video-profile/video-profile.constants.ts:7-10`), whereas the new product requirement requires up to **5 minutes (300 seconds)**.
2. **Missing Transcription, AI Reporting, and Queue Pipelines:**  
   The database model `VideoProfile` already contains placeholder fields (`transcript`, `analysisSummary`, `metrics`, `analysisStatus`, `fluencyScore`, `grammarScore`, `communicationScore`), but **zero backend code, queues, or background workers exist to populate them**. `analysisStatus` remains permanently `NOT_STARTED`.
3. **Storage Abstraction & Local Disk Reliance:**  
   File storage currently routes through `CloudStorageService` (`backend/src/integrations/storage/storage.service.ts:36-59`), which defaults to `LocalStorageProvider` (`./storage_vault`). While S3/R2 configuration keys exist in `.env.example`, `@aws-sdk/client-s3` is **not installed** in `backend/package.json`. Video streaming currently loads entire file buffers or slices into Node.js process memory via `fs.readFile()` / `fs.open()` and pipes HTTP 206 bytes ranges directly through the NestJS event loop.
4. **AI Infrastructure Status:**  
   Google Gemini API is integrated in `backend/src/modules/org/money/ai.service.ts:319-345` via direct HTTP `fetch` using `GEMINI_API_KEY` (targeting `gemini-2.5-flash`). `backend/src/integrations/ai/gemini.service.ts` is a stub. Neither OpenAI Whisper nor any audio transcription provider is currently installed or configured.
5. **Background Processing & Distributed State:**  
   `BullMQService` (`backend/src/integrations/bullmq/bullmq.service.ts:23-40`) is a **stub logger**, and `RedisService` (`backend/src/integrations/redis/redis.service.ts:19-46`) is an **in-memory JavaScript `Map` fallback**. Docker Compose (`docker/docker-compose.yml:1-26`) only provisions `postgres:15-alpine`.
6. **Security Vulnerabilities & Gaps:**  
   - Both candidate and recruiter video streaming endpoints accept a JWT passed in the query string (`?token=...`), which exposes user session tokens to browser history, proxy access logs, and referrer headers.
   - Recruiter video authorization (`backend/src/modules/candidate/video-profile/video-profile.service.ts:425-434`) verifies candidate ownership or existing job applications, but **omits verification of token unlock status** for candidates browsed through Global Talent Search.
   - Candidate video deletion (`backend/src/modules/candidate/video-profile/video-profile.service.ts:319-359`) is currently unrestricted, lacking retention and active application lock rules.
7. **Lowest-Cost Storage Recommendation:**  
   - **Recommended (Lowest Operational TCO & Zero Egress):** **Cloudflare R2** with backend-authorized presigned URLs. At \$0.015/GB-month storage and \$0.00/GB data transfer (zero egress fees), Cloudflare R2 provides the lowest total cost of ownership for video streaming, completely removes heavy video I/O from the application server, and bypasses server disk limits.
   - **Fallback (Lowest Initial Friction / Zero External Cloud Dependency):** **Persistent Linux Server Storage (Local Vault)** via dedicated host volume with streaming node streams (refactoring memory buffer reads to `fs.createReadStream`). Suitable for development or small closed pilots (<500 candidates), but scales poorly on disk and server network bandwidth.

---

## 2. Repository and Architecture Overview

### Technology Stack Confirmed in Repository

| Layer | Declared / Confirmed Technology | Evidence File & Location |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js (v20+), TypeScript 5.7.3, NestJS 10.4.15 | [backend/package.json:28-36, 70](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/package.json#L28-L70) |
| **Database & ORM** | PostgreSQL 15 (Docker), Prisma ORM 6.4.0 | [docker/docker-compose.yml:2-17](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/docker/docker-compose.yml#L2-L17), [backend/package.json:37, 64](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/package.json#L37) |
| **Frontend Framework** | React 18.3.1, TypeScript 5.7.3, Vite 6.4.0 | [frontend/package.json:18-24](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/package.json#L18-L24) |
| **Frontend Styling** | Tailwind CSS 3.4.17, PostCSS 8.5.2 | [frontend/package.json:33, 40](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/package.json#L33) |
| **Routing & State** | React Router DOM 6.29.0, TanStack React Query 5.66.0, Zustand 5.0.3 | [frontend/package.json:16, 23, 28](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/package.json#L16-L28) |
| **Video Processing** | Server-side child processes: `ffmpeg` and `ffprobe` | [backend/src/modules/candidate/video-profile/video-processor.service.ts:16, 42-87](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-processor.service.ts#L16-L87) |
| **Document Processing** | `pdf-parse` 1.1.1, `mammoth` 1.13.0, `pdfkit` 0.20.2 | [backend/package.json:42, 46-47](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/package.json#L42-L47) |
| **Email Transport** | `nodemailer` 10.0.16 | [backend/package.json:43](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/package.json#L43) |

### Top-Level Monorepo Structure

```
Clyptus-software-solutions-job-portal/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma              # Database schema (PostgreSQL)
│   │   ├── migrations/                # Versioned SQL migrations
│   │   └── seed-org.ts                # Organization seed script
│   ├── src/
│   │   ├── common/                    # Guards, decorators, filters, interceptors
│   │   ├── config/                    # configuration.ts (centralized config)
│   │   ├── database/                  # PrismaService database abstraction
│   │   ├── integrations/              # Storage, AI, BullMQ, Redis, Email, OpenSearch
│   │   ├── modules/
│   │   │   ├── audit/                 # Audit logging service
│   │   │   ├── candidate/             # Candidate portal (auth, profile, resume, video-profile)
│   │   │   ├── org/                   # Recruiter/ATS workspace (jobs, applicants, pipeline)
│   │   │   └── platform/              # Platform Super Admin operations
│   │   └── main.ts                    # NestJS bootstrap, CORS, CSP, global pipes
│   └── test/                          # Unit and E2E test suites
├── docker/
│   ├── docker-compose.yml             # Local PostgreSQL container definition
│   └── README.md                      # Database lifecycle documentation
├── frontend/
│   ├── src/
│   │   ├── portals/
│   │   │   ├── candidate/             # Candidate onboarding, profile, video recorder
│   │   │   └── org/                   # Recruiter workspace, candidate detail, video player
│   │   └── routes/                    # React Router configuration
└── CANDIDATE_VIDEO_INTRO_AUDIT.md     # This comprehensive audit report
```

---

## 3. Existing Features Confirmed by Source Inspection

| Feature Area | Status | Evidence (File & Line) | Description |
| :--- | :---: | :--- | :--- |
| **Candidate Onboarding Flow** | **CONFIRMED** | [backend/.../candidate-onboarding.service.ts:360-484](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/profile/candidate-onboarding.service.ts#L360-L484)<br>[frontend/.../OnboardingPage.tsx:321-333](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/onboarding/OnboardingPage.tsx#L321-L333) | 5-step wizard. Step 1 (Personal info), Step 2 (Experience/Education), Step 3 (Skills/Preferences), Step 4 (Resume upload - mandatory), Step 5 (AI Video Interview - optional / skippable). |
| **Step 5 Disabled Video Button** | **CONFIRMED** | [frontend/.../Step5VideoInterview.tsx:20, 98-112](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/onboarding/Step5VideoInterview.tsx#L20-L112) | `const VIDEO_INTERVIEW_ENABLED = false;` disables "Start Interview" button with "Coming Soon" badge. "Skip for now" sets `videoInterviewStatus: 'SKIPPED'` and completes onboarding. |
| **Resume Upload & Parsing** | **CONFIRMED** | [backend/.../candidate-resume.controller.ts:43-58](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/profile/candidate-resume.controller.ts#L43-L58)<br>[backend/.../candidate-resume.service.ts:65-120, 134-327](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/profile/candidate-resume.service.ts#L65-L327) | Validates PDF/DOC/DOCX/TXT up to 10MB (`MAX_DOCUMENT_FILE_SIZE`). Extracts text synchronously using `pdf-parse` and `mammoth`. Writes to storage via `CloudStorageService.uploadFile()`. Syncs to ATS candidate rows. |
| **Candidate Video Profile Recording & Upload** | **CONFIRMED** | [backend/.../video-profile.controller.ts:54-70](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.controller.ts#L54-L70)<br>[frontend/.../VideoRecordModal.tsx:87-259](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoRecordModal.tsx#L87-L259)<br>[frontend/.../VideoUploadModal.tsx:56-100](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoUploadModal.tsx#L56-L100) | Live browser webcam/mic recording with `MediaRecorder` (slices: 500ms, WebM/MP4 fallback). Client-side and server-side duration checks currently bound to 30s–180s. Uploads to `candidate/video-profile`. |
| **Server-side Video Transcoding & ffprobe** | **CONFIRMED** | [backend/.../video-processor.service.ts:90-130, 135-236](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-processor.service.ts#L90-L236) | Transcodes input video via child process `ffmpeg` to H.264/AAC MP4 with `+faststart`. Probes duration using `ffprobe` with multi-tier fallback (packet timestamps, stderr parsing, client timer). |
| **Candidate & Recruiter Video Playback (HTTP 206)** | **CONFIRMED** | [backend/.../video-profile.controller.ts:81-89, 113-122](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.controller.ts#L81-L122)<br>[backend/.../recruiter-video-profile.controller.ts:47-60](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/recruiter-video-profile.controller.ts#L47-L60)<br>[backend/.../video-profile.service.ts:506-549](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.service.ts#L506-L549) | `pipeMediaStream()` handles HTTP 206 Range requests (`bytes=start-end`), parsing headers and returning byte subarrays from memory buffer. |
| **Recruiter Video Profile View Component** | **CONFIRMED** | [frontend/.../RecruiterVideoProfilePanel.tsx:22-112](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/org/recruiter/RecruiterVideoProfilePanel.tsx#L22-L112) | Recruiter panel rendering `<video src="/api/v1/recruiter/candidates/:id/video-profile/stream?token=...">`. Does **not** display transcript or AI report. |
| **Mutual Exclusivity Logic** | **CONFIRMED** | [backend/.../video-profile.service.ts:85-98, 171-184](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.service.ts#L85-L184)<br>[frontend/.../VideoProfileSection.tsx:59-69](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoProfileSection.tsx#L59-L69) | A candidate cannot record an AI Video Profile if an AI Video Interview is active (`videoMode === 'INTERVIEW'`), returning HTTP 409 Conflict. |
| **Feature B: Real-Time AI Interview Placeholder** | **CONFIRMED** | [frontend/.../VideoInterviewModal.tsx:23-109](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoInterviewModal.tsx#L23-L109)<br>[frontend/.../RightRail.tsx:30, 235-260](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/RightRail.tsx#L30-L260) | UI stub modal describing a 15-minute timed interactive interview with 5 questions. `VIDEO_INTERVIEW_ENABLED = false` in `RightRail.tsx`. No backend interactive session engine exists. |
| **Video Speech Transcription Pipeline** | **MISSING** | Checked `backend/src/modules/candidate/video-profile/` and `backend/src/integrations/ai/` | No speech-to-text service or extraction logic exists. `VideoProfile.transcript` is never written. |
| **AI Candidate Introduction Report** | **MISSING** | Checked `backend/src/modules/candidate/video-profile/` and `backend/src/modules/org/money/ai.service.ts` | No structured report prompt, parser, or storage exists for candidate video introductions. |
| **Processing State Queue / Worker** | **MISSING** | Checked `backend/src/integrations/bullmq/` | `BullMQService` is a mock. No background processor updates `analysisStatus` to `PROCESSING` or `COMPLETED`. |

---

## 4. Existing File Storage and Resume Upload Architecture

### Implementation Details

The storage layer is encapsulated in `backend/src/integrations/storage/`:
- **Interface:** `IStorageProvider` ([storage.interface.ts:13-18](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/integrations/storage/storage.interface.ts#L13-L18)) defines `putObject()`, `getObject()`, `deleteObject()`, and `objectExists()`.
- **Default Provider:** `LocalStorageProvider` ([local-storage.provider.ts:12-115](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/integrations/storage/local-storage.provider.ts#L12-L115)) writes objects to `STORAGE_LOCAL_DIR` (default: `./storage_vault`). Sidecar `.meta.json` files persist content-type and metadata.
- **Path Traversal Guard:** `resolveSafePath()` strictly enforces `!key.includes('..')` and `fullPath.startsWith(this.baseDir)`.
- **Cloud Provider Fallback:** [storage.service.ts:50-58](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/integrations/storage/storage.service.ts#L50-L58) explicitly checks if `STORAGE_PROVIDER` is `'s3'` or `'r2'`, but because `@aws-sdk/client-s3` is not installed, it logs a warning and falls back to `LocalStorageProvider`.

### How Resume Uploads Work

1. Candidate submits `multipart/form-data` to `POST /api/v1/candidate/profile/resume` ([candidate-resume.controller.ts:43-58](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/profile/candidate-resume.controller.ts#L43-L58)).
2. `FileInterceptor('file')` loads the entire file into memory as a Node `Buffer`.
3. Validation in `CandidateResumeService.uploadResume()` verifies file extension (`.pdf`, `.doc`, `.docx`, `.txt`) and magic bytes ([document-validator.util.ts:74-95](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/integrations/storage/document-validator.util.ts#L74-L95)).
4. `extractTextFromDocument()` runs synchronously: `pdf-parse` for PDFs, `mammoth` for DOCX (capped at 200,000 characters).
5. File buffer is passed to `CloudStorageService.uploadFile()`:
   - File written to `./storage_vault/resumes/candidates/{userId}/{uuid}-{sanitizedName}`.
   - Database record `CandidateProfile` is updated with `resumeStorageKey`, `resumeFileName`, `resumeText`, `resumeParseStatus: 'DONE'`.
   - Previous resume storage key is deleted.
   - Linked ATS records in `Candidate` are updated.

### Resume Streaming & Playback Comparison

When a recruiter downloads a resume ([recruiter.service.ts:600-652](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/org/recruiter/recruiter.service.ts#L600-L652)):
- The backend retrieves the entire buffer from `CloudStorageService.retrievePrivateObject()`.
- The buffer is returned via `res.send(storedObject.buffer)`.
- **Contrast with Video:** For resumes (100KB – 2MB), buffering in memory is acceptable. For 5-minute video files (30MB – 100MB+), buffering full files in memory during concurrent playback will trigger severe Node.js V8 heap pressure and potential Out-Of-Memory (OOM) crashes.

---

## 5. Existing AI, Transcription, and Background Processing Infrastructure

### AI Service Inventory

1. **Google Gemini via Direct HTTP Fetch (Active in ATS Module):**  
   - Location: `backend/src/modules/org/money/ai.service.ts:319-345`.
   - Implementation: `gemini(prompt: string)` calls `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` using native Node.js `fetch` and headers `{ 'x-goog-api-key': process.env.GEMINI_API_KEY }`.
   - Model: Defaults to `gemini-2.5-flash` (or `process.env.GEMINI_MODEL`).
   - Uses: Candidate-job matching explanation, job description enhancements, interview question generation.
   - Token Metering: Deducts organization tokens (`this.metered(ctx, feature, ...)`).
2. **Platform Gemini AI Service (Stub):**  
   - Location: `backend/src/integrations/ai/gemini.service.ts:13-26`.
   - Implementation: Returns hardcoded mock analytics summaries.
3. **Resume Parsing AI (Heuristic Fallback):**  
   - Location: `backend/src/modules/candidate/profile/resume-parser.service.ts:680-685`.
   - Implementation: Uses regex pattern matching (`SECTION_HEADER_PATTERNS`, `DEGREE_PATTERNS`) rather than an external LLM.

### Transcription Status

- **Status:** **MISSING**.  
- No transcription client (OpenAI Whisper, Deepgram, Google Cloud Speech-to-Text, or local whisper.cpp) is installed or referenced in `backend/package.json` or source files.

### Background Queue & Scheduled Job Status

- **BullMQ:** Stub only. `BullMQService.enqueue()` logs `[TODO: BULLMQ DISPATCH]` and returns a synthetic job ID string ([bullmq.service.ts:31-39](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/integrations/bullmq/bullmq.service.ts#L31-L39)). Neither `bullmq` nor `ioredis` is installed in `backend/package.json`.
- **Redis:** Stub only. `RedisService` stores items in an in-memory `Map` with expiration timestamps ([redis.service.ts:21-45](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/integrations/redis/redis.service.ts#L21-L45)). No real Redis connection is established.
- **Scheduled Cron Jobs:** `@nestjs/schedule` is **not installed**. Zero `@Cron()` decorators exist.

---

## 6. Existing Prisma Models and Relevant Relationships

### Confirmed Database Models

```
┌─────────────────────────────────┐
│              User               │
│─────────────────────────────────│
│ id: String (UUID)               │
│ email: String                   │
│ role: UserRole                  │
│ organisationId: String?         │
└────────────────┬────────────────┘
                 │ 1:1
                 ▼
┌─────────────────────────────────┐       1:N       ┌──────────────────────────────┐
│        CandidateProfile         │────────────────►│          Candidate           │
│─────────────────────────────────│                 │ (Org-Scoped ATS Projection)  │
│ id: String (UUID)               │                 │──────────────────────────────│
│ userId: String (Unique FK)      │                 │ id: String (UUID)            │
│ resumeStorageKey: String?       │                 │ organisationId: String (FK)  │
│ onboardingStatus: Enum          │                 │ userId: String? (FK)         │
│ videoMode: CandidateVideoMode   │                 │ resumeUrl: String?           │
│ videoInterviewStatus: Enum      │                 └──────────────────────────────┘
└────────────────┬────────────────┘
                 │ 1:1
                 ▼
┌─────────────────────────────────┐
│          VideoProfile           │
│─────────────────────────────────│
│ id: String (UUID)               │
│ candidateProfileId: String (UQ) │
│ storageKey: String              │
│ thumbnailKey: String?           │
│ mimeType: String                │
│ durationSeconds: Float          │
│ sizeBytes: Int                  │
│ consentGivenAt: DateTime?       │
│ analysisStatus: Enum            │
│ transcript: String? (Text)      │
│ fluencyScore: Float?            │
│ communicationScore: Float?      │
│ grammarScore: Float?            │
│ metrics: Json?                  │
│ analysisSummary: Json?          │
│ snapshotKeys: String[]          │
│ reportPdfKey: String?           │
│ analyzedAt: DateTime?           │
└─────────────────────────────────┘
```

### Exact Schema Definitions

1. **`VideoProfile` Model** ([backend/prisma/schema.prisma:1276-1301](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/prisma/schema.prisma#L1276-L1301)):
   ```prisma
   model VideoProfile {
     id                 String              @id @default(uuid())
     candidateProfileId String              @unique
     storageKey         String
     mimeType           String
     durationSeconds    Float
     sizeBytes          Int
     thumbnailKey       String?
     consentGivenAt     DateTime?
     analysisStatus     VideoAnalysisStatus @default(NOT_STARTED)
     transcript         String?             @db.Text
     fluencyScore       Float?
     communicationScore Float?
     grammarScore       Float?
     metrics            Json?               @default("{}")
     analysisSummary    Json?               @default("{}")
     snapshotKeys       String[]            @default([])
     reportPdfKey       String?
     analyzedAt         DateTime?
     createdAt          DateTime            @default(now())
     updatedAt          DateTime            @updatedAt

     candidateProfile   CandidateProfile    @relation(fields: [candidateProfileId], references: [id], onDelete: Cascade)

     @@map("candidate_video_profiles")
   }
   ```
2. **`CandidateVideoMode` Enum** ([schema.prisma:1263-1267](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/prisma/schema.prisma#L1263-L1267)):
   `NONE`, `PROFILE`, `INTERVIEW`.
3. **`VideoAnalysisStatus` Enum** ([schema.prisma:1269-1274](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/prisma/schema.prisma#L1269-L1274)):
   `NOT_STARTED`, `PROCESSING`, `COMPLETED`, `FAILED`.
4. **`VideoInterviewStatus` Enum** ([schema.prisma:298-303](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/prisma/schema.prisma#L298-L303)):
   `NOT_STARTED`, `SKIPPED`, `IN_PROGRESS`, `COMPLETED`.
5. **Existing Migration:**  
   `backend/prisma/migrations/20261013170000_add_video_profile/migration.sql` successfully added `candidate_video_profiles`, `CandidateVideoMode`, and `VideoAnalysisStatus` to PostgreSQL.

---

## 7. Existing Authentication, RBAC, and Tenant Isolation

### Authentication Architecture

- **Session State:** Governed by `PlatformSession` in PostgreSQL ([schema.prisma:59-75](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/prisma/schema.prisma#L59-L75)).
- **Guard Enforcement:** `JwtAuthGuard` ([jwt-auth.guard.ts:20-125](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/common/guards/jwt-auth.guard.ts#L20-L125)) extracts JWT from:
  1. Header: `Authorization: Bearer <token>`
  2. Query Param Fallback: `req.query.token` ([jwt-auth.guard.ts:39-41](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/common/guards/jwt-auth.guard.ts#L39-L41))
- **Token Verification:** Computes SHA-256 hash of the token, queries `PlatformSession.findUnique({ where: { tokenHash } })`, verifies expiry (`expiresAt`), revocation (`revokedAt`), and user active status (`user.isActive`).

### Role-Based Access Control (RBAC)

- Roles defined in `UserRole` enum ([schema.prisma:186-194](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/prisma/schema.prisma#L186-L194)): `PLATFORM_SUPER_ADMIN`, `PLATFORM_ADMIN`, `ORGANISATION_SUPER_ADMIN`, `ORGANISATION_ADMIN`, `RECRUITER`, `CANDIDATE`.
- Evaluated via `@Roles(...)` decorator and `RolesGuard` ([roles.guard.ts:16-41](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/common/guards/roles.guard.ts#L16-L41)).

### Tenant Isolation Audit

1. **Candidate Isolation:**  
   Candidate operations (`getVideoProfile`, `uploadVideoProfile`, `deleteVideoProfile`, `streamVideo`) read `actor.userId` exclusively from the verified JWT payload (`@CurrentUser()`). Candidates can never read or mutate another candidate's video.
2. **Recruiter Authorization Check in Video Profile Service:**  
   In [video-profile.service.ts:425-434, 487-496](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.service.ts#L425-L496):
   ```typescript
   if (actor.organisationId && actor.role !== UserRole.PLATFORM_SUPER_ADMIN) {
     const allowed =
       candidate.organisationId === actor.organisationId ||
       (await this.prisma.application.count({
         where: { candidateId, organisationId: actor.organisationId },
       })) > 0;
     if (!allowed) {
       throw new ForbiddenException('You do not have permission to view this candidate');
     }
   }
   ```
3. **Confirmed Authorization Flaw (Global Talent Search Disconnect):**  
   In the Recruiter ATS, candidates discovered via Global Talent Search must be unlocked using organization tokens (`TOKEN_COSTS.RESUME_VIEW = 2`) before contact information and resume downloads are permitted ([recruiter.service.ts:600-607](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/org/recruiter/recruiter.service.ts#L600-L607)).  
   However, `video-profile.service.ts` **omits the unlock check entirely**. If an organization candidate record exists for any reason, or if an applicant applied to one job in an org, the recruiter can stream the candidate's video introduction without verifying profile visibility or unlock permissions.

---

## 8. Existing Frontend Components and Integration Points

### Candidate Portal Components

1. **`OnboardingPage.tsx`** ([frontend/.../OnboardingPage.tsx:321-333](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/onboarding/OnboardingPage.tsx#L321-L333)):  
   Controls the multi-step onboarding wizard. Step 5 renders `Step5VideoInterview`.
2. **`Step5VideoInterview.tsx`** ([frontend/.../Step5VideoInterview.tsx:20-156](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/onboarding/Step5VideoInterview.tsx#L20-L156)):  
   Presents the onboarding introduction to video assessment. Feature flag `VIDEO_INTERVIEW_ENABLED = false` keeps "Start Interview" disabled. "Skip for now" cleanly invokes `onSkip()`.
3. **`VideoProfileSection.tsx`** ([frontend/.../VideoProfileSection.tsx:39-424](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoProfileSection.tsx#L39-L424)):  
   Candidate dashboard profile component. Contains:
   - Inline HTML5 `<video>` player pointing to `/api/v1/candidate/video-profile/stream`.
   - Modals for live recording (`VideoRecordModal`) and file upload (`VideoUploadModal`).
   - Mutual exclusivity enforcement against AI interview mode.
   - Delete confirmation dialog (`ConfirmDialog`).
4. **`VideoRecordModal.tsx`** ([frontend/.../VideoRecordModal.tsx:51-659](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoRecordModal.tsx#L51-L659)):  
   Full camera/microphone recording workflow:
   - Permission prompts (`navigator.mediaDevices.getUserMedia`).
   - 3-2-1 visual countdown.
   - Live mirrored camera preview.
   - Elapsed timer, minimum duration threshold indicator, 3-minute hard ceiling (needs updating to 5 minutes).
   - Review playback, re-record trigger, consent checkbox, and chunked upload with progress bar.
5. **`VideoUploadModal.tsx`** ([frontend/.../VideoUploadModal.tsx:37-414](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/candidate/pages/workspace/profile/sections/VideoUploadModal.tsx#L37-L414)):  
   Drag-and-drop file upload with client-side duration validation via DOM `<video>` metadata inspection.

### Recruiter Workspace Components

1. **`RecruiterVideoProfilePanel.tsx`** ([frontend/.../RecruiterVideoProfilePanel.tsx:22-112](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/org/recruiter/RecruiterVideoProfilePanel.tsx#L22-L112)):  
   Embedded into the candidate profile view (`frontend/src/portals/org/recruiter/ProfilePage.tsx:414`).  
   - Reads `candidate.videoProfile`.
   - Streams video via `<video src="/api/v1/recruiter/candidates/:id/video-profile/stream?token=...">`.
   - **Gaps:** Does not fetch or display speech transcripts, analysis summary, or structured report facts.

---

## 9. Storage Options Comparison

### Evaluation Assumptions

To provide an objective cost and feasibility comparison, we establish the following baseline production usage model:
- **Candidate Volume:** 2,000 active candidates with video introductions in Year 1.
- **Video Duration & Bitrate:** 5-minute video, transcoded to H.264 720p at ~1.5 Mbps bitrate (video + 128 kbps audio) $\approx$ **55 MB per candidate video**.
- **Total Storage Ingested:** $2,000 \times 55\text{ MB} \approx$ **110 GB total storage**.
- **Playback Frequency:** Each candidate video is reviewed an average of 4 times by recruiters during hiring rounds $\approx$ 4 views $\times$ 55 MB = **220 MB data transfer per candidate** $\approx$ **440 GB egress per month**.
- **Current Official Pricing References (to verify at deployment):**
  - Cloudflare R2: [cloudflare.com/developer-platform/r2/](https://www.cloudflare.com/developer-platform/r2/) (\$0.015/GB-mo storage, \$0.00 egress).
  - AWS S3 Standard: [aws.amazon.com/s3/pricing/](https://aws.amazon.com/s3/pricing/) (\$0.023/GB-mo storage, \$0.09/GB egress to Internet).

### Multi-Option Evaluation Matrix

| Evaluation Criteria | Option 1: Existing Local Vault (`LocalStorageProvider`) | Option 2: Dedicated Server Volume (`/var/data/videos`) | Option 3: Cloudflare R2 (Recommended) | Option 4: Amazon S3 (Fallback) |
| :--- | :--- | :--- | :--- | :--- |
| **Initial Implementation Effort** | **Very Low** (Already in repo, just adjust limits) | **Low** (Mount host directory into Docker / NestJS) | **Low to Medium** (Add `@aws-sdk/client-s3` for S3 API presigning) | **Low to Medium** (Add `@aws-sdk/client-s3` for S3 API presigning) |
| **Storage Cost (110 GB)** | \$0.00 added (uses server SSD) | \$0.00 added (uses server SSD) | ~\$1.65 / month (first 10GB free = \$1.50/mo) | ~\$2.53 / month |
| **Egress / Playback Cost (440 GB/mo)** | \$0.00 added (consumed from server ISP bandwidth) | \$0.00 added (consumed from server ISP bandwidth) | **\$0.00 / month (Zero Egress Fees)** | ~\$39.60 / month (\$0.09/GB egress) |
| **Capacity & Growth Limits** | Strictly bounded by server host disk space. | Bounded by host block storage volume size. | **Virtually unlimited** elastic scaling. | **Virtually unlimited** elastic scaling. |
| **Reliability, Backups & DR** | **Poor.** Host disk failure loses all candidate videos unless custom rsync/cron scripts run. | **Moderate.** Relies on server snapshot / external volume backups. | **High.** Built-in 99.999999999% (11 9s) durability, multi-region redundancy. | **High.** Built-in 11 9s durability, cross-region replication available. |
| **Security & Access Control** | App serves files through HTTP range; streams bound to app process. | App serves files through HTTP range; streams bound to app process. | **Private bucket.** Direct streaming via 15-minute presigned URLs. Bypasses app server. | **Private bucket.** Direct streaming via 15-minute presigned URLs. |
| **Operational Maintenance** | High server disk monitoring, log cleanup, backup maintenance. | Volume expansion, backup snapshot monitoring, disk pruning. | **Zero operational maintenance.** Fully managed serverless object store. | **Low operational maintenance.** Managed S3 lifecycle rules. |
| **Production ATS Suitability** | Unsuitable for production; acceptable for dev/demo only. | Acceptable for single-server pilot (<500 videos). Risky for multi-tenant growth. | **Best.** Enterprise-grade security, zero server load, global CDN edge playback. | **Good.** Standard enterprise choice, but carries variable egress bandwidth tax. |
| **Ease of Future Migration** | Complex (must migrate local disk files to object storage). | Complex (requires manual rsync to cloud). | Seamless S3-compatible API standard. | Seamless S3-compatible API standard. |

---

## 10. Recommended Low-Cost Storage Architecture

### Recommendation: Cloudflare R2 (Primary)

**Why Cloudflare R2 is the optimal choice for Clyptus:**
1. **Zero Data Transfer / Egress Fees:** Unlike Amazon S3, which charges ~\$0.09 per GB transferred out to recruiters watching videos, Cloudflare R2 has **zero egress charges**. For video streaming—where egress typically accounts for 85–90% of cloud storage invoices—R2 eliminates variable bandwidth costs entirely.
2. **Standard S3-Compatible API:** R2 implements the standard Amazon S3 REST API. Installing `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` enables signed direct uploads and signed direct playback URLs without proprietary lock-in.
3. **Offloading Application Server Bandwidth & Memory:** Videos are streamed directly from Cloudflare’s global edge network to authorized recruiters' browsers via short-lived (15-minute) presigned URLs. The NestJS backend handles only metadata, authentication, and URL signing, preventing video playback from consuming server memory or network sockets.
4. **Lowest Initial & Ongoing Cost:** Storing 110 GB costs under **\$1.70 per month** with zero egress fees, fitting the strict low-cost objective.

### Fallback Recommendation: Dedicated Ubuntu Server Persistent Volume with Node.js Streams

If an external cloud account cannot be provisioned immediately:
- **Design:** Mount a dedicated persistent host directory (e.g. `/var/clyptus/storage_vault`) to the application runtime.
- **Mandatory Architectural Fix:** Replace the current `fs.readFile()` in `LocalStorageProvider.getObject()` with `fs.createReadStream()`. Never read full 55MB video buffers into memory.
- **Backups:** Implement an automated, off-site daily backup cron script utilizing `rclone` or `borgbackup` to encrypt and replicate `/var/clyptus/storage_vault` to secondary off-site storage.

---

## 11. Proposed Video → Transcription → Report → Recruiter Playback Data Flow

```
+-------------------------------------------------------------------------------------------------------------+
|                                        CANDIDATE WORKFLOW                                                   |
+-------------------------------------------------------------------------------------------------------------+
  1. Candidate Profile / Onboarding -> Grants Consent & Camera Permissions -> Previews Audio/Video
  2. Records introduction (Max 5 min / 300 sec) -> Reviews playback -> Submits
  3. POST /candidate/video-profile (multipart/form-data)
       |
       v
+-------------------------------------------------------------------------------------------------------------+
|                                    BACKEND INGESTION (NestJS)                                               |
+-------------------------------------------------------------------------------------------------------------+
  4. VideoProfileService receives upload:
     a. Checks authentication & mutual exclusivity (rejects if AI interview active)
     b. Writes raw video to temporary scratch directory
     c. Invokes VideoProcessorService:
        - Transcodes to H.264/AAC MP4 (ffmpeg faststart)
        - Strictly validates duration: 30s <= duration <= 300s (with 1.0s tolerance)
        - Extracts 1280x720 JPEG thumbnail at 1s mark
        - Extracts clean 16kHz mono audio (audio.mp3 / audio.wav) for transcription
     d. Writes processed video & thumbnail to private Cloudflare R2 storage
     e. Upserts VideoProfile record:
        - storageKey: 'candidates/{profileId}/video-intro-{timestamp}.mp4'
        - thumbnailKey: 'candidates/{profileId}/thumb-{timestamp}.jpg'
        - analysisStatus: 'PENDING'
     f. Returns immediate HTTP 201 Created to candidate UI
       |
       v
+-------------------------------------------------------------------------------------------------------------+
|                                ASYNCHRONOUS PROCESSING PIPELINE                                             |
+-------------------------------------------------------------------------------------------------------------+
  5. Dispatches processing task (In-Process Job Queue / BullMQ worker with retry):
     a. Updates VideoProfile.analysisStatus = 'PROCESSING'
     b. Speech-to-Text Transcription:
        - Option A (Low-Cost / Existing Provider): Calls Google Gemini API with the extracted audio track
          Prompt: "Transcribe the candidate speech verbatim without editorializing."
        - Option B (Dedicated STT): Calls Whisper API / local whisper.cpp on Ubuntu server
     c. Structured Recruiter Report Generation:
        - Prompts Gemini (gemini-2.5-flash) using structured prompt & JSON schema:
          * Candidate Background (Education & work history)
          * Projects, Technologies & Tools
          * Skills & Current Upskilling
          * Certifications & Career Interests
          * Explicit Distinction: "statedByCandidate" vs "aiInferredSummary"
          * STRICT PROHIBITION: No personality ratings, no facial/attire evaluations, no hiring scores
     d. Updates VideoProfile in database:
        - transcript = <Full verbatim transcript>
        - analysisSummary = <Structured JSON report>
        - analysisStatus = 'COMPLETED'
        - analyzedAt = new Date()
     e. Error Handling:
        - If API failure / timeout occurs: increments retryCount
        - If retryCount > 3: marks analysisStatus = 'FAILED', logs error, alerts recruiter panel
       |
       v
+-------------------------------------------------------------------------------------------------------------+
|                                   RECRUITER PLAYBACK WORKFLOW                                               |
+-------------------------------------------------------------------------------------------------------------+
  6. Recruiter opens Candidate Profile in Recruiter Workspace:
     a. GET /api/v1/recruiter/candidates/:id/video-profile
     b. Backend verifies:
        - Recruiter authenticated (UserRole in RECRUITER, ORG_ADMIN, ORG_SUPER_ADMIN)
        - Recruiter belongs to candidate's org OR candidate applied to org job OR candidate unlocked
     c. Backend generates 15-minute presigned playback URL & presigned thumbnail URL
     d. Returns video metadata, presigned stream URL, processing status, transcript, and structured report
  7. Recruiter Video Panel renders:
     - Edge-accelerated HTML5 video player
     - Processing status pill (Pending, Processing, Available, Failed)
     - Interactive verbatim transcript tab
     - Structured candidate summary card with explicit fact labels
```

---

## 12. Proposed API Contracts

All endpoints are strictly labeled with their current repository status.

### Endpoint 1: Upload / Replace Candidate Video Introduction

- **Status:** **PARTIALLY IMPLEMENTED** (Implemented for 3-min max; requires updating duration ceiling to 5 min and triggering async transcription pipeline).
- **HTTP Route:** `POST /api/v1/candidate/video-profile`
- **Controller File:** `backend/src/modules/candidate/video-profile/video-profile.controller.ts:54-70`
- **Authorization:** `JwtAuthGuard`, `RolesGuard`, `@Roles(UserRole.CANDIDATE)`
- **Request Headers:** `Authorization: Bearer <JWT>`, `Content-Type: multipart/form-data`
- **Request Body:**
  - `video`: File binary (MP4, WebM, MOV; max 105MB).
  - `consent`: Boolean (`true` mandatory).
  - `clientDurationSeconds`: Number (optional client timer reference).
- **Validation:**
  - `consent === true` required; returns `400 Bad Request` if false.
  - Video file non-empty; returns `400 Bad Request`.
  - Mime type validated; duration checked via ffprobe: $30\text{s} \le \text{duration} \le 301.0\text{s}$.
  - Mutual exclusivity: returns `409 Conflict` if candidate has active AI interview.
- **Response Shape (`201 Created`):**
  ```json
  {
    "success": true,
    "data": {
      "id": "vp_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "hasVideo": true,
      "videoMode": "PROFILE",
      "videoInterviewStatus": "NOT_STARTED",
      "canRecordProfile": true,
      "canStartInterview": false,
      "durationSeconds": 274.5,
      "sizeBytes": 58249102,
      "mimeType": "video/mp4",
      "analysisStatus": "PENDING",
      "consentGivenAt": "2026-10-18T10:00:00.000Z",
      "hasThumbnail": true,
      "createdAt": "2026-10-18T10:00:00.000Z",
      "updatedAt": "2026-10-18T10:00:00.000Z"
    }
  }
  ```

---

### Endpoint 2: Read Candidate's Own Video Profile & Status

- **Status:** **PARTIALLY IMPLEMENTED** (Existing endpoint returns metadata; needs transcript and structured report projection).
- **HTTP Route:** `GET /api/v1/candidate/video-profile`
- **Controller File:** `backend/src/modules/candidate/video-profile/video-profile.controller.ts:45-52`
- **Authorization:** `JwtAuthGuard`, `RolesGuard`, `@Roles(UserRole.CANDIDATE)`
- **Request Headers:** `Authorization: Bearer <JWT>`
- **Response Shape (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "id": "vp_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "hasVideo": true,
      "videoMode": "PROFILE",
      "durationSeconds": 274.5,
      "analysisStatus": "COMPLETED",
      "transcript": "Hello, my name is Alex. I completed my B.Tech in Computer Science...",
      "report": {
        "candidateName": "Alex Sharma",
        "statedEducation": "B.Tech in Computer Science from NIT Trichy",
        "statedExperience": "2 years software engineer at Acme Corp",
        "statedProjects": ["E-commerce microservices engine", "Distributed caching proxy"],
        "statedSkills": ["Node.js", "NestJS", "PostgreSQL", "Docker", "TypeScript"],
        "currentUpskilling": "Kubernetes and Go",
        "statedCareerInterests": "Backend distributed systems engineering",
        "aiSummary": "Candidate clearly articulated background in backend engineering with strong Node.js/TypeScript foundation."
      },
      "createdAt": "2026-10-18T10:00:00.000Z",
      "updatedAt": "2026-10-18T10:05:00.000Z"
    }
  }
  ```

---

### Endpoint 3: Read Recruiter Candidate Video Introduction & AI Report

- **Status:** **PARTIALLY IMPLEMENTED** (Existing endpoint returns video metadata; needs transcript, structured report, and access-check hardening).
- **HTTP Route:** `GET /api/v1/recruiter/candidates/:id/video-profile`
- **Controller File:** `backend/src/modules/candidate/video-profile/recruiter-video-profile.controller.ts:34-45`
- **Authorization:** `JwtAuthGuard`, `RolesGuard`, `@Roles(RECRUITER, ORG_ADMIN, ORG_SUPER_ADMIN)`
- **Request Headers:** `Authorization: Bearer <JWT>`
- **Validation:**
  - Verifies candidate exists in database.
  - Verifies recruiter belongs to same organization OR candidate has submitted application to recruiter's org OR recruiter has unlocked candidate profile in Talent Search. Returns `403 Forbidden` if unauthorized.
- **Response Shape (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "candidateId": "cand_12345",
      "candidateName": "Alex Sharma",
      "id": "vp_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "hasVideo": true,
      "durationSeconds": 274.5,
      "analysisStatus": "COMPLETED",
      "videoPlaybackUrl": "https://<bucket>.r2.cloudflarestorage.com/candidates/.../video.mp4?X-Amz-Signature=...",
      "thumbnailUrl": "https://<bucket>.r2.cloudflarestorage.com/candidates/.../thumb.jpg?X-Amz-Signature=...",
      "transcript": "Hello, my name is Alex. I completed my B.Tech in Computer Science...",
      "report": {
        "statedBackground": "NIT Trichy graduate with 2 years at Acme Corp",
        "statedProjects": ["E-commerce microservices engine", "Distributed caching proxy"],
        "statedSkills": ["Node.js", "NestJS", "PostgreSQL", "Docker", "TypeScript"],
        "currentUpskilling": "Kubernetes and Go",
        "careerInterests": "Backend distributed systems",
        "aiInferredSummary": "Candidate demonstrates practical experience with microservices architectures and backend TypeScript."
      },
      "uploadedAt": "2026-10-18T10:00:00.000Z"
    }
  }
  ```

---

### Endpoint 4: Retry Failed Video Processing

- **Status:** **PROPOSED** (New endpoint required for reliability).
- **HTTP Route:** `POST /api/v1/recruiter/candidates/:id/video-profile/retry-processing`
- **Purpose:** Allows authorized recruiters or candidates to safely re-trigger speech transcription and report generation when previous processing failed (`analysisStatus === 'FAILED'`).
- **Authorization:** `JwtAuthGuard`, `RolesGuard`, `@Roles(RECRUITER, ORG_ADMIN, CANDIDATE)`
- **Validation:**
  - Verifies `VideoProfile` exists.
  - Verifies `analysisStatus === 'FAILED'`. Returns `400 Bad Request` if status is already `COMPLETED` or `PROCESSING`.
  - Rate limited to maximum 3 retry attempts per video.
- **Response Shape (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "id": "vp_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "analysisStatus": "PENDING",
      "message": "Video processing queued for retry"
    }
  }
  ```

---

### Endpoint 5: Delete Candidate Video Profile

- **Status:** **EXISTING / NEEDS REVISION**
- **HTTP Route:** `DELETE /api/v1/candidate/video-profile`
- **Controller File:** `backend/src/modules/candidate/video-profile/video-profile.controller.ts:72-79`
- **Authorization:** `JwtAuthGuard`, `RolesGuard`, `@Roles(UserRole.CANDIDATE)`
- **Recommended Revision:** Add lifecycle guard: If candidate has submitted applications within the last 30 days that are actively under review (`STAGE !== 'REJECTED'`), prompt candidate with confirmation warning or enforce retention policy according to company legal requirements.

---

## 13. Proposed Database Changes

### Evaluation of Existing Schema

The `candidate_video_profiles` table already exists in PostgreSQL via migration `20261013170000_add_video_profile`. It provides:
- `id` (UUID PK)
- `candidateProfileId` (Unique FK referencing `candidate_profiles.id`)
- `storageKey`, `thumbnailKey`, `mimeType`, `durationSeconds`, `sizeBytes`
- `consentGivenAt`, `analysisStatus`, `transcript`
- `analysisSummary` (JSONB)
- `metrics` (JSONB)
- `snapshotKeys` (Text Array)
- `reportPdfKey` (Text)
- `analyzedAt`, `createdAt`, `updatedAt`

### Recommended Schema Enhancements (Non-Breaking Additions)

To support robust background processing, retry management, and explicit distinction between stated facts and AI inferences, the following incremental columns are recommended:

```prisma
model VideoProfile {
  // Existing fields retained intact...
  id                 String              @id @default(uuid())
  candidateProfileId String              @unique
  storageKey         String
  mimeType           String
  durationSeconds    Float
  sizeBytes          Int
  thumbnailKey       String?
  consentGivenAt     DateTime?
  analysisStatus     VideoAnalysisStatus @default(NOT_STARTED)
  transcript         String?             @db.Text
  fluencyScore       Float?
  communicationScore Float?
  grammarScore       Float?
  metrics            Json?               @default("{}")
  analysisSummary    Json?               @default("{}")
  snapshotKeys       String[]            @default([])
  reportPdfKey       String?
  analyzedAt         DateTime?
  createdAt          DateTime            @default(now())
  updatedAt          DateTime            @updatedAt

  // Proposed additions for Feature A production reliability:
  audioStorageKey    String?             // Key for extracted audio track (MP3/WAV)
  processingError    String?             // Last failure message if status == FAILED
  retryCount         Int                 @default(0) // Tracks retry attempts (max 3)
  statedFacts        Json?               @default("{}") // Explicitly stated candidate data
  aiInferences       Json?               @default("{}") // AI summary & topic tags

  candidateProfile   CandidateProfile    @relation(fields: [candidateProfileId], references: [id], onDelete: Cascade)

  @@index([analysisStatus])
  @@map("candidate_video_profiles")
}
```

### Justification & Backward Compatibility
- **All additions are optional / nullable:** Zero breaking changes to existing database queries.
- **Index on `analysisStatus`:** Allows background workers to swiftly locate stalled or pending jobs (`WHERE analysisStatus = 'PENDING'`).
- **No database migrations executed during this audit.**

---

## 14. Security, Privacy, Reliability, and Operational Risks

### Security Findings

| Risk ID | Severity | Category | Confirmed Finding | Remediation |
| :--- | :---: | :--- | :--- | :--- |
| **SEC-01** | **High** | Session / Token Leak | `JwtAuthGuard` accepts tokens in `req.query.token` ([jwt-auth.guard.ts:39-41](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/common/guards/jwt-auth.guard.ts#L39-L41)). Frontend passes full user JWT in `<video src="...stream?token=...">` ([RecruiterVideoProfilePanel.tsx:31](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/frontend/src/portals/org/recruiter/RecruiterVideoProfilePanel.tsx#L31)). Token leaks to reverse proxy logs and browser history. | Transition video playback to **short-lived (15-min) presigned R2/S3 URLs** or an ephemeral signed media HMAC token (`?mediaSig=...`). Remove query-param session tokens. |
| **SEC-02** | **High** | Authorization Bypass | `VideoProfileService.getRecruiterVideoProfile` ([video-profile.service.ts:425-434](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.service.ts#L425-L434)) checks org ID and application count, but **omits `candidates.isUnlocked(ctx, candidateId)`**. Recruiters browsing locked profiles in Talent Search could potentially stream video introductions without unlocking. | Add mandatory `assertUnlocked()` check for recruiter requests when accessing candidate video profiles. |
| **SEC-03** | **Medium** | Server DoS / OOM | `pipeMediaStream()` loads entire video files into Node memory buffers via `storage.retrievePrivateObject()` before slicing chunks ([video-profile.service.ts:515-548](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-profile.service.ts#L515-L548)). Concurrent 55MB–100MB streams will exhaust Node V8 heap. | Stream using Node.js `fs.createReadStream(path, { start, end })` or bypass backend entirely via direct presigned Cloudflare R2 URLs. |
| **SEC-04** | **Medium** | Content Security Policy | `backend/src/main.ts:37-39` sets CSP without a `media-src` directive. Falling back to `default-src 'self'` will block direct playback from cloud object storage (R2/S3). | Update CSP in `main.ts` to include `media-src 'self' blob: https:;`. |

### Privacy & AI Compliance Risks

1. **Biometric & Discriminatory Evaluation Safeguards:**  
   The candidate introduction report must never attempt to analyze candidate emotion, facial features, voice pitch, accent, beauty, or personality indicators. It must strictly summarize stated facts (education, experience, technologies) and clearly label AI summaries.
2. **Informed Consent Retention:**  
   `VideoProfile.consentGivenAt` timestamp is recorded upon submission. Candidates must retain the right to withdraw consent and delete or replace their recording.

### Reliability & Operational Risks

1. **Missing FFmpeg Binaries on Host:**  
   `VideoProcessorService` relies on external binaries `ffmpeg` and `ffprobe` ([video-processor.service.ts:48-87](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-processor.service.ts#L48-L87)). If uninstalled on the Ubuntu server, uploads fail with `503 Service Unavailable`.
2. **Crash Recovery for Incomplete Transcoding:**  
   If the Node.js server restarts during video transcoding, temporary directories in `os.tmpdir()` (`clyptus-video-*`) may be orphaned. A startup sweep routine should prune temporary directories older than 1 hour.

---

## 15. Testing Gaps and Proposed Tests

### Existing Test Coverage Confirmed

- **Unit Tests:** `video-profile.service.spec.ts` (324 lines, tests mutual exclusivity, duration rejections, upload mock).
- **Duration Tests:** `video-processor.service.spec.ts` (69 lines, tests 29.5s–181.0s duration bounds).

### Testing Gaps Identified

1. **Zero Tests for 5-Minute Duration:** Tests still assert failure for videos longer than 181 seconds ([video-processor.service.spec.ts:63-66](file:///c:/Users/Lenovo/Desktop/clyptus/Clyptus-software-solutions-job-portal/backend/src/modules/candidate/video-profile/video-processor.service.spec.ts#L63-L66)).
2. **Zero Tests for Transcription & AI Reporting:** No unit or integration tests exist for speech-to-text, Gemini prompt formatting, JSON report parsing, or transcription failure handling.
3. **Zero Tests for Recruiter Authorization Rules:** No tests verify that unauthorized recruiters are blocked from streaming videos or viewing transcripts.
4. **Zero E2E Upload Flow Tests:** No test covers multipart chunked upload, thumbnail generation, and database state transitions end-to-end.

### Proposed Test Suite

```
backend/test/
├── video-profile/
│   ├── video-profile-auth.spec.ts           # Verifies candidate isolation & recruiter unlock checks
│   ├── video-transcription.spec.ts          # Mocks Gemini audio transcription and structured report parsing
│   ├── video-stream-range.spec.ts           # Tests HTTP 206 partial content range requests
│   └── video-upload-pipeline.e2e-spec.ts    # End-to-end test from upload to completed report
```

---

## 16. Prioritized Implementation Roadmap

### Milestone 1: Core Foundation & Duration Upgrade (Smallest Safe End-to-End Milestone)
1. Update `MAX_SECONDS` constant from 180 (3 min) to 300 (5 min) across backend and frontend constants files.
2. Update `VideoProcessorService` duration tolerance to 301.0 seconds.
3. Update `VideoRecordModal` and `VideoUploadModal` UI labels, timers, and progress bars to 5:00 max.
4. Add audio extraction (`ffmpeg -i input.mp4 -vn -acodec libmp3lame audio.mp3`) to `VideoProcessorService`.

### Milestone 2: Cloud Storage Hardening (Cloudflare R2 Integration)
1. Add `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` to `backend/package.json`.
2. Implement S3/R2 provider in `CloudStorageService` supporting presigned download URLs.
3. Update CSP headers in `backend/src/main.ts` to permit `media-src 'self' blob: https:`.
4. Migrate streaming endpoints to issue secure 15-minute presigned URLs, eliminating JWT query string tokens.

### Milestone 3: Speech-to-Text Transcription & Structured AI Report
1. Implement `VideoTranscriptionService`: send extracted audio track to Google Gemini API.
2. Implement structured JSON extraction prompt separating `statedFacts` from `aiInferences`.
3. Persist transcript and report into `VideoProfile.transcript` and `VideoProfile.analysisSummary`.
4. Add error recovery: retry count and `analysisStatus: 'FAILED'` handling.

### Milestone 4: Recruiter Experience & Authorization Hardening
1. Enforce `candidates.isUnlocked()` in `RecruiterVideoProfileController`.
2. Update `RecruiterVideoProfilePanel.tsx` to render:
   - Full video player with presigned URL.
   - Verbatim transcript accordion with copy function.
   - Structured candidate introduction summary card.
   - Processing status indicator (Pending, Processing, Completed, Failed with retry).

### Milestone 5: Candidate Review & Lifecycle Rules
1. Display transcript and report summary in candidate's `VideoProfileSection`.
2. Add replacement and re-recording flow with retention confirmation.

---

## 17. Exact Files to Reuse and Proposed Files to Create or Modify

### Existing Files to Reuse (Directly Leveraged)

1. `backend/src/integrations/storage/storage.service.ts` — Storage service abstraction.
2. `backend/src/modules/org/money/ai.service.ts` — Existing Google Gemini fetch pattern.
3. `backend/src/modules/candidate/video-profile/video-profile.module.ts` — NestJS module container.
4. `backend/src/modules/candidate/profile/candidate-onboarding.service.ts` — Skip onboarding step handler.
5. `frontend/src/portals/candidate/pages/workspace/profile/sections/VideoRecordModal.tsx` — Camera/mic recording UI.
6. `frontend/src/portals/candidate/pages/workspace/profile/sections/VideoUploadModal.tsx` — Video file upload UI.
7. `frontend/src/portals/org/recruiter/RecruiterVideoProfilePanel.tsx` — Recruiter video panel.

### Existing Files to Modify

| Relative File Path | Required Modification |
| :--- | :--- |
| `backend/src/modules/candidate/video-profile/video-profile.constants.ts` | Change `MAX_SECONDS = 300`, `MAX_DURATION_TOLERANCE_SECONDS = 301.0`. |
| `frontend/src/portals/candidate/lib/video-profile.constants.ts` | Change `MAX_SECONDS = 300`. |
| `backend/src/modules/candidate/video-profile/video-processor.service.ts` | Update duration validation; add audio extraction method (`extractAudio`). |
| `backend/src/modules/candidate/video-profile/video-profile.service.ts` | Connect audio extraction; trigger async transcription; integrate unlock guard check; update DTO projections. |
| `backend/src/modules/candidate/video-profile/recruiter-video-profile.controller.ts` | Add endpoint to retry failed processing; return transcript and report. |
| `backend/src/main.ts` | Add `media-src 'self' blob: https:;` to CSP header. |
| `frontend/src/portals/org/recruiter/RecruiterVideoProfilePanel.tsx` | Add tabs for verbatim transcript and structured report card; remove raw JWT query string. |
| `frontend/src/portals/candidate/pages/onboarding/Step5VideoInterview.tsx` | Update description copy from 3 min to 5 min. |

### Proposed New Files to Create

| Proposed Relative File Path | Purpose |
| :--- | :--- |
| `backend/src/modules/candidate/video-profile/video-transcription.service.ts` | Service handling audio transcription and structured report generation via Gemini API. |
| `backend/src/modules/candidate/video-profile/dto/video-report.dto.ts` | TypeScript interface and DTO for structured recruiter report. |
| `backend/src/integrations/storage/s3-storage.provider.ts` | S3/R2 storage provider implementing `IStorageProvider` with presigned URL support. |
| `backend/test/video-profile/video-profile-pipeline.spec.ts` | Unit and integration tests for video transcription and authorization. |

---

## 18. Open Questions Requiring Human Confirmation

1. **AI Transcription Provider Selection:**  
   Should we standardize on the existing **Google Gemini API** (`gemini-2.5-flash`) for both audio transcription and report summarization (lowest friction, single API key), or do you prefer a dedicated transcription provider such as **OpenAI Whisper API** or self-hosted **whisper.cpp** on the Ubuntu server?
2. **Candidate Video Lifecycle & Retention:**  
   When a candidate deletes or replaces their video introduction, should videos attached to active recruiter job applications be archived for a mandatory retention period (e.g. 30 or 90 days for compliance), or deleted immediately from storage?
3. **Talent Search Access Model:**  
   Should viewing a candidate's video introduction require a recruiter token unlock (similar to resume downloads at 2 tokens), or should the video introduction be viewable for free as a screening teaser while locking contact details?
4. **Cloudflare Account Availability:**  
   Is a Cloudflare account available for provisioning an R2 bucket, or should Milestone 1 deploy using the dedicated Ubuntu Linux server's persistent disk volume?
