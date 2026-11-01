# AI Interview Module — System Context & Architecture Reference

> **Current Milestone**: Durable fixed-question answer processing and final transcript-gated assessment (2026-10-28)  
> **Verification Status**: Stabilization pass complete: 13 relevant backend suites (324 tests) and 6 relevant frontend suites (60 tests) passed; both typechecks and Prisma migration status passed on local PostgreSQL. Live R2/STT/LLM integration was not exercised.

---

## 1. Working Protocol for AI Agents

1. **Read this context document first** before conducting extensive multi-file inspections.
2. **Inspect only task-relevant files**: Avoid whole-codebase audits when targeting a specific endpoint, service, or component.
3. **Verify current behavior against source code**: Treat this document as an authoritative roadmap, but verify constructor dependencies, Prisma fields, and method signatures before editing.
4. **Implement strictly within approved scope**: Do not add unnecessary external dependencies (e.g. BullMQ, Redis), unapproved migrations, or modify unrelated modules (e.g. recruiter ATS, candidate profile, self-intro video).
5. **Preserve data integrity & immutability**:
   - Questions are generated once before the interview. There are no adaptive follow-ups or per-answer LLM evaluations.
   - Final assessment input consists only of encrypted-at-rest, server-transcribed answers for every planned question. Client-supplied answer text is untrusted and ignored.
   - Completed assessment reports are immutable: never overwrite `COMPLETED` assessments during retry or failure reconciliation.
6. **Bounded retry safety**: AI-provider failures must never loop infinitely. Retry attempts are capped at 3 attempts using `sessionProgression.assessmentAttempts` before persisting a terminal `FAILED` assessment.
7. **Run only focused non-video tests**: Execute the focused Jest and Vitest suites for AI interview components. Never run expensive FFmpeg, R2 upload, or video playback integration suites unless explicitly instructed.
8. **Update this file** whenever a milestone or architectural contract is changed or completed.

---

## 2. Architecture & File Locations

```
backend/
├── prisma/
│   ├── schema.prisma                                        # AiInterviewSession, AiInterviewAssessment, etc.
│   └── migrations/
│       ├── 20261023072256_add_ai_interview_session/
│       ├── 20261026081905_add_ai_interview_invitations/
│       ├── 20261026104922_add_ai_interview_recording/
│       ├── 20261026120000_add_ai_interview_mode_and_job_snapshot/
│       ├── 20261026180500_add_maintenance_leases/
│       └── 20261027110000_add_candidate_feedback_to_assessment/
└── src/
    └── modules/
        ├── candidate/ai-interview/                          # Core AI Interview Module
        │   ├── AI_CONTEXT.md                                # This authoritative system context file
        │   ├── candidate-ai-interview.module.ts             # Module registration & DI configuration
        │   ├── candidate-ai-interview.controller.ts         # /api/v1/candidate/ai-interviews endpoints
        │   ├── candidate-ai-interview.service.ts            # Session lifecycle, timers, turn progression
        │   ├── candidate-ai-interview-assessment.service.ts # Core evaluation engine & report generation
        │   ├── candidate-ai-interview-assessment-scheduler.service.ts # Recovery scheduler for COMPLETION_PENDING
        │   ├── candidate-ai-interview-ai.service.ts         # LLM prompt grounding (OpenAI/Gemini)
        │   ├── candidate-ai-interview-speech.service.ts     # Speech-to-text (Whisper/Google Cloud Speech)
        │   ├── candidate-ai-interview-recording.service.ts  # Video recording lifecycle & presigned URLs
        │   ├── candidate-ai-interview-recording-scheduler.service.ts # Recording retention & cleanup worker
        │   ├── candidate-ai-interview.constants.ts          # Limits, enums, progression interfaces
        │   ├── candidate-context.helper.ts                  # Safe resume grounding extraction
        │   ├── job-snapshot.helper.ts                       # Frozen job description snapshot extraction
        │   ├── speech-to-text-provider.interface.ts         # ISpeechToTextProvider interface & token
        │   └── dto/
        │       ├── ai-interview-assessment.dto.ts           # Assessment & Improvement Report DTOs
        │       ├── ai-interview-recording.dto.ts            # Recording initialization/completion DTOs
        │       ├── candidate-ai-interview-invitation.dto.ts # Inbox listing & RSVP DTOs
        │       ├── complete-ai-interview-session.dto.ts     # Session completion DTO
        │       ├── create-ai-interview-session.dto.ts       # Session creation DTO
        │       └── submit-ai-interview-answer.dto.ts        # Turn answer submission DTO
        └── org/hiring/                                      # Recruiter ATS AI Interview Hooks
            ├── hiring.controller.ts                         # /api/v1/org/applications/:appId/ai-interview/...
            └── applications.service.ts                      # Recruiter assessment trigger & fetch methods

frontend/
└── src/portals/candidate/
    ├── components/
    │   ├── FaceAttentionIndicator.tsx                       # Status badge & privacy info modal for face attention
    │   └── FaceAttentionIndicator.test.tsx                  # 7 unit tests covering 5 states & privacy disclosures
    ├── hooks/
    │   ├── useFaceAttentionDetector.ts                      # Browser hook managing MediaPipe FaceLandmarker lifecycle
    │   └── useFaceAttentionDetector.test.ts                 # 7 unit tests covering init, detection, cleanup, errors
    ├── lib/
    │   ├── api.ts                                           # candidateApi client methods
    │   └── types.ts                                         # Typed frontend response interfaces
    ├── pages/workspace/
    │   ├── AiInterviewPage.tsx                              # 5-state interview & improvement report UI
    │   └── AiInterviewPage.test.tsx                         # Focused Vitest unit tests
    └── utils/
        ├── faceAttentionEstimator.ts                        # Pure math heuristic for head yaw/pitch & iris deflection
        └── faceAttentionEstimator.test.ts                   # 10 unit tests for vector boundary cases
```

---

## 3. Database Schema & Prisma Models

### 1. `AiInterviewSession` (`ai_interview_sessions`)
- **Primary Key**: `id` (UUID).
- **Mode (`AiInterviewMode`)**:
  - `RESUME_ONLY`: Self-practice grounded exclusively in candidate profile and verified spoken answers.
  - `RECRUITER_L1`: Job-application interview grounded exclusively in frozen `jobSnapshot` and verified spoken answers.
- **Status (`AiInterviewSessionStatus`)**:
  `READY` -> `IN_PROGRESS` -> `COMPLETION_PENDING` -> `COMPLETED`  
  *(Terminal exception states: `ABANDONED`, `EXPIRED`).*
- **Authoritative Timing**:
  - `selectedDurationSeconds`: 300s to 1500s (default: 1200s / 20 min).
  - `startedAt`, `deadlineAt`, `completedAt`: Server-authoritative timestamps. Client timestamps are never trusted.
- **Progression**:
  - `questionPlan` (JSON): Frozen question pool generated at preparation.
  - `sessionProgression` (JSON): Current question ID, completed question IDs, and progression CAS state. Adaptive follow-up state is not used.
  - `progressionVersion` (Int): Atomic Compare-and-Swap (CAS) counter preventing turn-race conditions.

### 2. `AiInterviewAssessment` (`ai_interview_assessments`)
- **Relations**: `aiInterviewSessionId` (Unique 1-to-1 with `AiInterviewSession`).
- **Status (`AiInterviewAssessmentStatus`)**: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`.
- **Recruiter Evaluation**: `overallScore`, `summary`, `dimensions` (answerRelevance, technicalAccuracy, explanationQuality, skillAlignment), `strengths`, `gaps`, `recommendations`, `questionAssessments`.
- **Candidate Evaluation**: `candidateFeedback` (JSON) containing `headlineSummary`, `strengths`, `skillsToImprove`, `learningRecommendations`, `nextSteps`, `questionFeedback`.

### 3. `MaintenanceLease` (`maintenance_leases`)
- **Purpose**: PostgreSQL-backed atomic distributed locking across multi-replica pods without Redis.
- **Structure**: `key` (PK VARCHAR(100)), `owner_token` (VARCHAR(100)), `acquired_at` (TIMESTAMPTZ), `expires_at` (TIMESTAMPTZ).
- **Lease Keys**:
  - `ai_assessment_claim:${sessionId}` (60s lease per session evaluation).
  - `ai_assessment_reconciliation_lease` (60s lease for background assessment sweep).
  - `ai_interview_recording_cleanup_lease` (cleanup worker lease).

### 4. `AiInterviewAnswerSubmission` (`ai_interview_answer_submissions`)
- One immutable token receipt per session, bound to the exact audio bytes by SHA-256.
- The private R2 object key and PostgreSQL `RECEIVED` row are committed before the client advances. The response's next question comes from the frozen plan and authoritative server progression.
- A database-polled worker claims rows using expiring lease tokens, transcribes asynchronously, and records `COMPLETED` or a recoverable failure. Expired `PROCESSING` leases are recoverable after process restart.
- Successfully transcribed audio is deleted promptly. Failed audio is retained for up to seven days. Transcripts are encrypted using the required `AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY` and cleared after final assessment persistence.

---

## 4. Privacy, Security, & Context Isolation

1. **Context Isolation**:
   - **`RESUME_ONLY`**: The AI evaluator receives **only** candidate resume data and server-derived spoken answer evidence. Job descriptions, application IDs, and recruiter notes are **never** passed.
   - **`RECRUITER_L1`**: The AI evaluator receives **only** frozen `jobSnapshot` benchmark data and server-derived spoken answer evidence. Candidate resume data is **never** passed into the job assessment prompt.
2. **Report Separation**:
   - Candidates **never** receive numerical recruiter scores, dimension breakdowns, hiring recommendations (`ADVANCE_TO_NEXT_ROUND`, `REJECT`), or recruiter notes.
   - If a candidate queries `GET /api/v1/candidate/ai-interviews/:sessionId/assessment` on a `RECRUITER_L1` session, the server throws `403 Forbidden`.
   - Candidates read constructive growth coaching via `GET /api/v1/candidate/ai-interviews/:sessionId/improvement-report`.
3. **Temporary Durable Answer Processing**:
   - Accepted answer audio is temporarily stored in private R2 so a backend restart cannot lose it. Audio is deleted after successful transcription, or after seven days if processing fails.
   - Transcripts are AES-256-GCM encrypted in PostgreSQL until all required answers are available and final assessment persistence succeeds, then cleared in the report transaction.
   - No per-answer LLM call or adaptive follow-up is made. Client-supplied answer text is ignored.
4. **Ownership & Non-Enumeration Protection**:
   - Querying a session that does not exist OR belongs to another candidate returns an identical `404 NotFoundException("Interview session not found")`. This prevents session ID enumeration.

---

## 5. Lifecycle & Execution Engine (Milestone 4A.1)

### Assessment Triggering Rules
1. **Transcript-Gated Final Assessment**:
   - Final answer acceptance moves the session to `COMPLETION_PENDING`; this means all planned answers were submitted, not that processing is complete.
   - Final LLM evaluation starts only after every planned answer has a valid completed transcript. Both `RESUME_ONLY` and recruiter-invited `RECRUITER_L1` sessions are evaluated automatically.
   - Voluntary early exit marks the session `ABANDONED`; an incomplete session at its deadline becomes `EXPIRED`. Neither gets an assessment. Leaving/reloading an active page preserves `IN_PROGRESS` until the deadline.
2. **Scheduler Reconciliation Worker** (`CandidateAiInterviewAssessmentSchedulerService`):
   - Periodic cron interval: every 60 seconds (default).
   - Queries a bounded batch of sessions in `COMPLETION_PENDING` where no assessment exists. The assessment service verifies every transcript before calling the LLM.
   - Multi-replica safe via `maintenance_leases` table.
   - In-process safe via immediate `isSweepInProgress` lock.
3. **Retry Safety & Failure Handling**:
   - Transient AI provider failures (timeouts, 500s) increment `sessionProgression.assessmentAttempts`.
   - Bounded at `MAX_ASSESSMENT_ATTEMPTS = 3`.
   - Permanent failures (e.g. non-retryable 400/404, missing evidence, or attempt exhaustion >= 3) deterministically persist `status: FAILED` and update session status to `COMPLETED`.
   - This prevents infinite scheduler retries without needing BullMQ or Redis.
4. **Completed Report Protection & Concurrency**:
   - In-flight promises coalesced in-memory via `inFlightAssessments` Map.
   - Multi-replica execution coordinated via PostgreSQL `ai_assessment_claim:${sessionId}` lease.
   - Database `P2002` unique constraint on `aiInterviewSessionId` prevents duplicate assessments.
   - `persistFailedAssessment` explicitly checks for existing `COMPLETED` assessment before modifying anything, preventing expired leases or late scheduler runs from overwriting a valid report.

---

## 6. API Contracts

### Candidate Improvement Report
`GET /api/v1/candidate/ai-interviews/:sessionId/improvement-report`

- **401 Unauthorized**: Missing/invalid candidate JWT.
- **404 Not Found**: Session does not exist OR belongs to another candidate.
- **200 OK — `COMPLETED`**:
  ```json
  {
    "sessionId": "UUID",
    "mode": "RESUME_ONLY",
    "status": "COMPLETED",
    "headlineSummary": "Strong problem-solving fundamentals...",
    "strengths": ["PostgreSQL optimization"],
    "skillsToImprove": ["Distributed tracing"],
    "learningRecommendations": ["Study OpenTelemetry patterns"],
    "nextSteps": ["Build a small telemetry proof of concept"],
    "questionFeedback": [
      {
        "questionId": "q_1",
        "competency": "Architecture",
        "constructiveFeedback": "Demonstrated solid understanding of indexing."
      }
    ],
    "evaluatedAt": "2026-10-27T12:00:00.000Z"
  }
  ```
- **200 OK — `PENDING` / `PROCESSING`**:
  ```json
  {
    "sessionId": "UUID",
    "mode": "RESUME_ONLY",
    "status": "PENDING",
    "headlineSummary": null,
    "strengths": [],
    "skillsToImprove": [],
    "learningRecommendations": [],
    "nextSteps": [],
    "questionFeedback": [],
    "evaluatedAt": null
  }
  ```
- **200 OK — `FAILED`**:
  ```json
  {
    "sessionId": "UUID",
    "mode": "RESUME_ONLY",
    "status": "FAILED",
    "headlineSummary": null,
    "strengths": [],
    "skillsToImprove": [],
    "learningRecommendations": [],
    "nextSteps": [],
    "questionFeedback": [],
    "evaluatedAt": null
  }
  ```

### Recruiter Assessment (Internal)
`POST /api/v1/org/applications/:applicationId/ai-interview/assessment`  
`GET /api/v1/org/applications/:applicationId/ai-interview/assessment`

- Scoped to recruiter's organization and permissions via `applicationScope(ctx)`.
- Rejects access to `RESUME_ONLY` sessions (`403 Forbidden`).
- Returns full recruiter evaluation including `overallScore`, dimension breakdown, and internal hiring notes.

---

## 7. Verified Testing Commands

Always run these focused suites to verify changes without triggering expensive video/media processing:

### Backend Unit Tests
```powershell
cd backend
npm test -- candidate-ai-interview.service.spec.ts candidate-ai-interview-assessment.service.spec.ts candidate-ai-interview-assessment-scheduler.service.spec.ts
```

### Backend Type Check
```powershell
cd backend
npx tsc --noEmit
```
*Historical Review Status (2026-10-27): Exit code 0, 0 errors.*

### Frontend Unit Tests
```powershell
cd frontend
npx vitest run src/portals/candidate/utils/faceAttentionEstimator.test.ts src/portals/candidate/components/FaceAttentionIndicator.test.tsx src/portals/candidate/hooks/useFaceAttentionDetector.test.ts src/portals/candidate/pages/workspace/AiInterviewPage.test.tsx
```
*Milestone 4A.5 Verification (2026-10-27): 53 tests passed across 4 suites in 9.98s.*

### Frontend Type Check
```powershell
cd frontend
npx tsc --noEmit
```
*Milestone 4A.5 Verification (2026-10-27): Exit code 0, 0 errors.*

### Backend Unit Tests
```powershell
cd backend
npm test -- candidate-ai-interview.service.spec.ts candidate-ai-interview-assessment.service.spec.ts candidate-ai-interview-assessment-scheduler.service.spec.ts candidate-ai-interview-speech.service.spec.ts candidate-ai-interview-ai.service.spec.ts
```
*Speech Transcription 404 & Evaluation Evidence Resolution (2026-10-27): 179 tests passed across 5 suites in 23.57s.*

### Backend Type Check
```powershell
cd backend
npx tsc --noEmit
```
*Speech Transcription 404 & Evaluation Evidence Resolution (2026-10-27): Exit code 0, 0 errors.*

---

## 8. Exact Relevant Files Changed (Milestone 4A, 4A.1, 4A.2, 4A.3, 4A.4 & 4A.5)

### Backend Files
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview-speech.service.ts`:
  - Updated fallback speech model from deprecated `'gemini-2.5-flash'` to verified multimodal model `'gemini-3.5-flash'` (benchmark: 3.9s latency with audio inlineData and silence detection).
  - Added safe diagnostic duration and stage logging (`[Speech Provider] Initiating transcription request`, `[Speech Provider] Completed transcription in Xms`).
  - Added sanitized error response extraction with API key redaction (`key=[REDACTED]`) and explicit 404 model context (`Speech transcription model not found or unsupported (<model>): <sanitized message>`).
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview-speech.service.spec.ts`:
  - Updated expected default model test to `'gemini-3.5-flash'`.
  - Added unit tests for 404 unsupported model error handling, sensitive API key redaction, 500 server error, and raw text fallback (22 tests total).
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview-assessment.service.ts`:
  - Configured `getCandidateImprovementReport` to populate a constructive `headlineSummary` explaining why an evaluation could not be completed when `assessment.status === FAILED` due to lack of verified answer evidence.
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview-assessment.service.spec.ts`:
  - Added unit test verifying typed FAILED improvement report returns safe, constructive explanation when session lacks answer evidence (37 tests total).
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview-ai.service.ts`:
  - Updated default Gemini model to `gemini-3.5-flash-lite` (verified latency reduction from 18.75s–55.68s down to 2.12s for structured JSON question plans).
  - Configured `thinkingConfig: { thinkingBudget: 0 }` for reasoning-enabled models to eliminate heavy reasoning overhead when generating structured JSON output.
  - Added safe, targeted diagnostic logging with stage and duration tracking (`[AI Provider] Initiating Gemini call`, `[AI Provider] Completed Gemini call in Xms`, `[AI Provider] HTTP status/timeout after Xms`) while strictly redacting API keys, tokens, and candidate profile data.
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview-ai.service.spec.ts`: Added unit tests verifying `gemini-3.5-flash-lite` default, environment override, and `thinkingConfig: { thinkingBudget: 0 }` injection for reasoning models (30 tests total).
- `backend/src/modules/candidate/ai-interview/candidate-ai-interview.service.ts`:
  - Added safe diagnostic duration and stage logging in `executeQuestionPreparation` (`[Question Preparation] Starting preparation`, `AI generated questions in Xms`, `Successfully persisted question plan in Xms`).
  - Preserved multi-layer idempotency (in-flight request deduplication map and atomic database CAS updates) to prevent duplicate question generation on retry.

### Frontend Files
- `frontend/package.json`:
  - Added `@mediapipe/tasks-vision` dependency for browser-based face landmark detection.
- `frontend/src/portals/candidate/utils/faceAttentionEstimator.ts`:
  - Pure vector arithmetic function `estimateAttentionFromLandmarks` calculating normalized horizontal yaw ratio (`noseTip.x - eyeMidX`) and vertical pitch ratio (`noseTip.y - eyeMidY`) from MediaPipe 3D face mesh landmarks.
  - Incorporates iris deflection calculations when 478-point iris landmarks are available.
  - Includes conservative indeterminate zone (`0.35 <= |yaw| <= 0.52`) that avoids guessing when candidate orientation is borderline.
- `frontend/src/portals/candidate/utils/faceAttentionEstimator.test.ts`:
  - 10 unit tests covering missing/null landmarks, tiny face rejection, centered face (`TOWARD_SCREEN`), left/right head yaw (`LOOKING_AWAY`), up/down pitch (`LOOKING_AWAY`), iris gaze deflection, and indeterminate boundary states.
- `frontend/src/portals/candidate/hooks/useFaceAttentionDetector.ts`:
  - Custom React hook managing `@mediapipe/tasks-vision` `FaceLandmarker` initialization, frame loops, and resource disposal.
  - Reuses the existing `<video>` webcam stream without requesting duplicate camera access.
  - Processes frames throttled to ~6 FPS (~166ms interval) using monotonically increasing `performance.now()`.
  - Implements an 8-second initialization timeout falling back gracefully to `UNAVAILABLE`.
  - Applies a 3-frame temporal ring buffer for smoothing out momentary detection jitter.
  - Cleans up animation frame loops and calls `landmarker.close()` on interview end or component unmount.
- `frontend/src/portals/candidate/hooks/useFaceAttentionDetector.test.ts`:
  - 7 unit tests covering inactive camera, initialization, toward-screen detection, looking-away detection, face-not-detected, initialization error fallback, and lifecycle unmount cleanup.
- `frontend/src/portals/candidate/components/FaceAttentionIndicator.tsx`:
  - Candidate-facing status badge placed directly beneath the webcam preview.
  - Implements the exact 5 required states: `Looking toward screen`, `Looking away`, `Face not detected`, `Detection unavailable`, and `Initializing detection`.
  - Displays a clear disclaimer that orientation is an approximate visual estimate and not proof of attention or cheating.
  - Provides an expandable privacy info popover explaining that 100% of processing happens in the browser and no biometric data is recorded or sent.
  - Prohibits fabricated percentages, confidence bars, and cheating labels.
- `frontend/src/portals/candidate/components/FaceAttentionIndicator.test.tsx`:
  - 7 unit tests verifying all 5 status badges, privacy information toggle, and the complete absence of percentages, scores, or cheating accusations.
- `frontend/src/portals/candidate/lib/api.ts`:
  - Configured dedicated 45s timeout margin for long-running generative AI endpoints (`prepareAiInterviewQuestions` and `submitAiInterviewAnswer`) while retaining 15s default for standard CRUD operations.
- `frontend/src/portals/candidate/pages/workspace/AiInterviewPage.tsx`:
  - Mounted `useFaceAttentionDetector` with the existing `videoPreviewRef` and `isCameraActive` state.
  - Embedded `<FaceAttentionIndicator>` directly below the webcam preview in the left column.
  - Mapped `report.headlineSummary` on `report.status === 'FAILED'` so candidate receives clear feedback on why evaluation is incomplete.
  - Added `handleRetryPrepareQuestions` handler and a dedicated **Retry Questions** action button (`#retry-prepare-questions-btn`) within the briefing card session error banner.
  - Preserved candidate retry-without-re-recording capability (`submitError` holding audio blob in component state).
- `frontend/src/portals/candidate/pages/workspace/AiInterviewPage.test.tsx`:
  - 29 unit tests covering session briefing, timer, recording lifecycle, retry recovery, and full page layout.

---

## 9. Completed Milestones & Status

| Milestone | Description | Status |
| --- | --- | --- |
| **Milestone 1** | Session foundation, durations, authoritative server timer | Complete |
| **Milestone 2A-2C** | Recruiter invitations inbox, job snapshots, tokenized acceptance | Complete |
| **Milestone 3A-3C** | Fixed prepared questions, durable answer receipts, asynchronous STT, and re-record recovery | Complete |
| **Milestone 3D** | Private R2 video recording, consent auditing, scheduled cleanup | Complete |
| **Prompt 1 / 1.2** | Core AI assessment engine, prompt grounding, answer evidence integrity | Complete |
| **Milestone 4A** | Candidate improvement report frontend integration & 5-state UI | Complete |
| **Milestone 4A.1** | Final report generation for both modes after every required transcript, reconciliation scheduler, typed report availability, and bounded retry safety | Complete |
| **Milestone 4A.2** | Responsive Two-Column AI Interview Visual Interface & Media Lifecycle: candidate live feed, AI listening indicator, active question card, camera fallback | Complete |
| **Milestone 4A.3** | Question Preparation Latency Optimization & Timeout Resilience: `gemini-3.5-flash-lite` (2.1s), 45s AI client timeout margin, stage diagnostic logging, briefing card retry recovery | Complete |
| **Milestone 4A.4** | Speech Transcription HTTP 404 Resolution: `gemini-3.5-flash` audio model, sanitized error logging, API key redaction, retry preservation | Complete |
| **Milestone 4A.5** | Privacy-First Client-Side Face Detection & Screen-Attention Estimation: MediaPipe FaceLandmarker, in-browser throttled processing (~6 FPS), zero frame sending, zero biometric persistence, 5-state UI, orientation heuristic | Complete |
| **Milestone 4A.6** | Durable R2 and PostgreSQL acceptance, backend-selected fixed question progression, restart-recoverable transcription, encrypted temporary transcripts, and transcript-gated final reports for both modes | **Complete & Stabilized (2026-10-28)** |

### Next Milestones
- **Milestone 4B**: Recruiter ATS integration for reviewing `RECRUITER_L1` assessments, side-by-side competency comparisons, and hiring workflow transitions.
- **Milestone 4C**: Asynchronous email / in-app notifications when an improvement report or recruiter assessment becomes ready.

---

## 10. Remaining Limitations & Root Cause Summary

1. **Root Cause of `timeout of 15000ms exceeded` (Milestone 4A.3)**:
   - Client-side Axios instance (`candidateAxios`) had a hardcoded blanket timeout of 15,000ms (`timeout: 15000`).
   - Resolved by: (1) adopting `gemini-3.5-flash-lite` (2.12s latency); (2) disabling thinking tokens (`thinkingBudget: 0`) when reasoning models are selected; (3) setting a 45s client timeout margin on AI generation endpoints; and (4) adding briefing card retry recovery.
2. **Root Cause of Speech Transcription HTTP 404 Error (Milestone 4A.4)**:
   - `candidate-ai-interview-speech.service.ts` defaulted to sunset `'gemini-2.5-flash'`.
   - Resolved by: updating default fallback to `'gemini-3.5-flash'` (3.9s latency with audio inlineData and silence detection), adding sanitized error response extraction with API key redaction (`key=[REDACTED]`), and preserving existing frontend retry-without-re-recording behavior.
3. **Milestone 4A.5 Privacy-First Face Detection & Screen-Attention Capabilities and Limitations**:
   - **Capabilities**: Uses `@mediapipe/tasks-vision` `FaceLandmarker` client-side in the candidate's browser to detect face landmarks and approximate head pose geometry (horizontal yaw ratio and vertical pitch ratio) alongside iris deflection. Displays 5 states: `Looking toward screen`, `Looking away`, `Face not detected`, `Detection unavailable`, and `Initializing detection`.
   - **Local Privacy Guarantee**: Webcam frames, landmark coordinates, gaze vectors, and attention data are processed strictly in-memory in the browser. Zero video frames or biometric data are transmitted to Gemini or backend servers. No biometric identifiers, landmarks, or gaze histories are stored in the database.
   - **Explicit Limitations & Ethical Safeguards**:
     - This is an **approximate visual head-orientation heuristic**, NOT laboratory-grade eye tracking or gaze estimation. Simple face presence is never labeled as eye tracking.
     - Natural head tilts, spectacles, multi-monitor setups, or glancing down at notes may legitimately trigger "Looking away" or indeterminate states.
     - Attention data is **never used to automatically score, rank, reject, or disqualify candidates**.
     - Indeterminate head angles within boundary regions (`0.35 <= |yaw| <= 0.52`) are treated conservatively as indeterminate/unavailable rather than guessing.
     - If the model fails to load, WebGL is unsupported, or camera access is denied, the interview proceeds normally without interruption or penalty.
4. **`RESUME_ONLY` vs `RECRUITER_L1` Triggering**: Both modes generate reports automatically after every planned answer has a valid server transcript. Candidates see improvement reports; authorized recruiters see analysis for invited sessions through the application dashboard.
5. **Audio Size & Single Chunk**: Voice processing handles audio payloads up to 15 MB in memory. Real-time streaming audio transcription is out of scope.
6. **Lease Expiry Cleanups**: PostgreSQL `maintenance_leases` table uses CAS timestamps (`expires_at < NOW()`). Expired rows remain until overwritten or cleared by maintenance routines.
7. **Retry Bounding**: AI provider failures are capped at 3 retries stored in Prisma `sessionProgression.assessmentAttempts` without external worker queues (BullMQ/Redis).
8. **Deployment prerequisites and verification limit**: Apply the additive answer-submissions migration before starting the backend. Configure the same valid 32-byte base64 `AI_INTERVIEW_TRANSCRIPT_ENCRYPTION_KEY` on every replica and retain it until pending reports finish. The local migration is applied and current; mocked unit/component suites and TypeScript checks pass. Live R2, speech provider, LLM, and multi-replica deployment were not exercised.

---

## 11. Milestone 1 — Security & Assessment Integrity (rubric v2)

### Session rules
- `RECRUITER_L1` sessions and any session linked to an application are created **only** by `acceptInvitation` (internal `invitationId` option). Request bodies get 403 (`mode: RECRUITER_L1`) or 400 (`applicationId`).
- Recruiter assessment and recording lookups use `findRecruiterInterviewSession` (`recruiter-interview-session.helper.ts`): the newest **ACCEPTED** invitation in the recruiter's organisation → its linked session → must be `RECRUITER_L1` for the same application. Practice sessions are never returned (404, existence not disclosed). A new invitation is the only way to authorise a retake; earlier attempts stay linked to their invitations.
- Deadline expiry everywhere uses `isPastDeadlineWithGrace` / `deadlineGraceCutoff` (`deadlineAt + EXPIRY_GRACE_PERIOD_SECONDS`, 30 s). An overdue start → `EXPIRED`. New answers and stored-answer retries are rejected after deadline + grace in both `IN_PROGRESS` and `COMPLETION_PENDING`.
- Answer replays: ownership is checked first (foreign/unknown sessions → 404); a same-token, same-question, same-bytes replay returns the existing row with `isReplay: true` and the **current** `sessionStatus`, never a next question for an ended session, and never creates rows. Token reuse for another question or different bytes → 409.
- At most one `RECEIVED`/`PROCESSING` answer per session/question (partial unique index `ai_interview_answer_submissions_one_active_per_question_idx`, migration `20261028160000_…`). Violations → 409 `An answer for this question is already processing`.

### Scoring (rubric `v2-anchored-weighted`)
- Anchored bands 0-20 / 21-40 / 41-60 / 61-80 / 81-100; weights technicalCorrectness 30, relevance 20, depthOfUnderstanding 20, problemSolving 15, communicationClarity 15.
- The model returns per-question, per-dimension scores with evidence quotes only. The server computes each question score (weighted), each dimension mean and the overall score (mean of question scores). No model-supplied totals are used.
- Strict validation (`validateAndSanitizeAssessment`): any missing, malformed, out-of-range or unevidenced field rejects the output — nothing is defaulted, clamped or templated. Scores above 20 require a verbatim quote from **that** answer's transcript (normalisation: Unicode NFC + collapsed whitespace only, ≤200 chars). Candidate-report text containing scores, percentages or hiring language is rejected.
- Evidence verification (`verifyEvidenceQuote`): the prompt asks for one contiguous clause from the answer, with no ellipses and never question text. Adjustments are made only **after** the text is verified verbatim, only remove text, and never change a score:
  - a quote found verbatim, ellipses included, is used as-is;
  - otherwise a leading or trailing `...`/`…` is removed (`ELLIPSIS_TRIMMED`);
  - an internal ellipsis splits the quote into at most 3 fragments of at least 10 characters each; every fragment must appear verbatim in the same answer, in order (`SPLIT_AT_ELLIPSIS`). Fragments are stored as separate `evidenceExcerpts` and never joined;
  - verified excerpts are cut at a word boundary to fit 200 characters combined (`SHORTENED_AT_WORD_BOUNDARY`).

  Rejected (retry, then `FAILED`): invented or paraphrased text, text from another answer, out-of-order fragments, and any excerpt contained in the question text (including when the candidate repeated the question aloud).
- Speaker labelling: each answer item is sent as `interviewerQuestion_NOT_EVIDENCE` (context only) and `candidateAnswerTranscript` (the only evidence source).
- Corrective retries: after a validation failure, the retry prompt is the original prompt plus a `CORRECTION REQUIRED` section. That section carries the latest validator reason and instructions to re-select evidence from the candidate's answer without lowering scores to avoid evidence. Validation is identical on every attempt. Reasons name only fields and question IDs; model-controlled text (e.g. an unknown `questionId`) is never echoed into logs or prompts. Provider errors (timeout, 429, 5xx) retry the unmodified prompt.
- Bounded calls: up to 3 provider calls per assessment (exponential backoff 1 s/2 s; only timeouts, network errors, 429, 5xx, empty or invalid output are retried), `maxOutputTokens` 8192, 30 s timeout; the automatic path still caps whole-assessment retries at 3 before persisting `FAILED`.
- Untrusted resume, JD and answer text is JSON-serialised with `<`/`>` escaped inside the `*_untrusted_data` sections. The full job description is sent (no truncation).
- Usage counters (calls, retries, failed calls, token counts, duration — never content) are stored in `sessionProgression.assessmentUsage` when the assessment is persisted.
- Unanswered/irrelevant answers score in the 0-20 band. Missing audio, transcription failure or invalid model output never produce a score: once nothing is in flight and deadline + grace has passed, the session gets a `FAILED` assessment (`INCOMPLETE_ANSWERS`) and its transcripts are wiped.

### Evidence quotes — access and retention (approved decision D1)
- Stored in `ai_interview_assessments.questionAssessments[].dimensions.*`:
  - `evidenceQuote`: the first verified excerpt;
  - `evidenceExcerpts`: every verified excerpt, ≤200 characters combined per question per dimension;
  - `evidenceAdjustments`: the audit trail of server-side trimming.
- Served only by `formatAssessmentResponse`: to recruiters for invitation-linked `RECRUITER_L1` sessions of their organisation, and to the candidate for their own `RESUME_ONLY` practice sessions. Never included in the candidate improvement report, and candidates cannot read `RECRUITER_L1` assessments (403).
- **Retention period: the lifetime of the assessment row.** No shorter automatic deletion exists yet; rows are removed only when the interview session is deleted (`onDelete: Cascade`). Raw transcripts are still deleted when the assessment is persisted. A time-bound retention policy for assessments/evidence is a later-milestone item.

---

## 12. Question de-duplication (2026-10-30)

- Plans are still generated once and frozen (no adaptive follow-ups). Repetition came from that single generation call: no instruction against repeats, no server-side check, and `validateAndSanitizeQuestions` accepted any list.
- `question-deduplication.helper.ts` (pure, deterministic) rejects exact, normalised, semantic (token-set similarity/containment), same-concept (same competency + moderate similarity) duplicates, and caps one competency at 2 questions. A deeper follow-up on a covered topic shares few content tokens and is accepted.
- `generateDistinctQuestions` (AI service) runs for both modes: at most `MAX_QUESTION_GENERATION_ATTEMPTS` (3) provider calls; only the shortfall is re-requested, with accepted questions listed as ALREADY COVERED. Fallback on topic exhaustion: a shorter plan down to `minimumDistinctQuestionCount` (target - 2); below that preparation fails (502) rather than present repeats or filler. Ids/orders are renumbered `q_1..q_n` before the plan is frozen.
- Refresh/retry/concurrency are unchanged and covered by tests: frozen plan + `questionPlan IS NULL` CAS, in-flight coalescing, `progressionVersion` CAS, answer-submission token idempotency.
- Tests: `question-deduplication.helper.spec.ts`, `question-deduplication.integration.spec.ts`.
