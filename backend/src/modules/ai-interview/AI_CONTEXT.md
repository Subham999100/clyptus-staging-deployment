# AI Interview Module — System Context & Architecture Reference

> **Current contract (2026-10-28):** Questions are fixed before the interview. `POST /candidate/ai-interviews/:sessionId/submit-answer` returns HTTP 202 only after private R2 storage and a PostgreSQL submission receipt succeed. The response supplies the next prepared question. Transcription runs from persisted work after acceptance; failed answers can be re-recorded. Both interview modes receive final reports only after every required transcript is valid. Incomplete interviews become `ABANDONED` or `EXPIRED` and do not produce assessments. The historical milestone notes below describe earlier behavior and are superseded by this contract. See `../candidate/ai-interview/AI_CONTEXT.md` for the current implementation map.

> **Current Milestone**: Reliable Candidate Report Generation (Milestone 4A.1)  
> **Last Verified Commit**: `4bb58ba`  
> **Verification Status**: Fully passing backend (117 unit tests) & frontend (19 unit tests) + clean TypeScript checks.

---

## 1. Working Protocol for Future AI Agents

1. **Read this context document first** before conducting extensive multi-file inspections.
2. **Inspect only task-relevant files**: Avoid whole-codebase audits when targeting a specific endpoint, service, or component.
3. **Verify current behavior against source code**: Treat this document as an authoritative roadmap, but verify constructor dependencies, Prisma fields, and method signatures before editing.
4. **Implement strictly within approved scope**: Do not add unnecessary dependencies (e.g. BullMQ, Redis), unapproved migrations, or modify unrelated modules (e.g. recruiter ATS, candidate profile, self-intro video).
5. **Run only focused non-video tests**: Execute the focused Jest and Vitest suites for AI interview components. Never run expensive FFmpeg, R2 upload, or video playback integration suites unless explicitly instructed.
6. **Update this file** whenever a milestone or architectural contract is changed or completed.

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
    ├── lib/
    │   ├── api.ts                                           # candidateApi client methods
    │   └── types.ts                                         # Typed frontend response interfaces
    └── pages/workspace/
        ├── AiInterviewPage.tsx                              # 5-state interview & improvement report UI
        └── AiInterviewPage.test.tsx                         # 19 focused Vitest unit tests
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
  - `sessionProgression` (JSON): Current question ID, completed question IDs, follow-up counts, and `answerArtifacts` (server-verified evidence).
  - `progressionVersion` (Int): Atomic Compare-and-Swap (CAS) counter preventing turn-race conditions.

### 2. `AiInterviewAssessment` (`ai_interview_assessments`)
- **Relations**: `aiInterviewSessionId` (Unique 1-to-1 with `AiInterviewSession`).
- **Status (`AiInterviewAssessmentStatus`)**: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`.
- **Recruiter Evaluation**: `overallScore`, `summary`, `dimensions` (answerRelevance, technicalAccuracy, explanationQuality, skillAlignment), `strengths`, `gaps`, `recommendations`, `questionAssessments`.
- **Candidate Evaluation**: `candidateFeedback` (JSON) containing `headlineSummary`, `strengths`, `skillsToImprove`, `learningRecommendations`, `nextSteps`, `questionFeedback`.

### 3. `MaintenanceLease` (`maintenance_leases`)
- **Purpose**: PostgreSQL-backed atomic distributed locking across multi-replica pods.
- **Structure**: `key` (PK VARCHAR(100)), `owner_token` (VARCHAR(100)), `acquired_at` (TIMESTAMPTZ), `expires_at` (TIMESTAMPTZ).
- **Lease Keys**:
  - `ai_assessment_claim:${sessionId}` (60s lease per session evaluation).
  - `ai_assessment_reconciliation_lease` (60s lease for background assessment sweep).
  - `ai_interview_recording_cleanup_lease` (cleanup worker lease).

---

## 4. Privacy, Security, & Context Isolation

1. **Context Isolation**:
   - **`RESUME_ONLY`**: The AI evaluator receives **only** candidate resume data and server-derived spoken answer evidence. Job descriptions, application IDs, and recruiter notes are **never** passed.
   - **`RECRUITER_L1`**: The AI evaluator receives **only** frozen `jobSnapshot` benchmark data and server-derived spoken answer evidence. Candidate resume data is **never** passed into the job assessment prompt.
2. **Report Separation**:
   - Candidates **never** receive numerical recruiter scores, dimension breakdowns, hiring recommendations (`ADVANCE_TO_NEXT_ROUND`, `REJECT`), or recruiter notes.
   - If a candidate queries `GET /api/v1/candidate/ai-interviews/:sessionId/assessment` on a `RECRUITER_L1` session, the server throws `403 Forbidden`.
   - Candidates read constructive growth coaching via `GET /api/v1/candidate/ai-interviews/:sessionId/improvement-report`.
3. **No Raw Transcript or Audio Storage**:
   - Raw spoken audio is processed in-memory by STT. Audio bytes and full transcripts are discarded after evidence extraction.
   - Only structured answer evidence artifacts (`keyPoints`, `limitations`, `relevanceScore`, `accuracyScore`, `briefFeedback`) are persisted in `sessionProgression.answerArtifacts`. Client-supplied answer text in payloads is untrusted and ignored.
4. **Ownership & Non-Enumeration Protection**:
   - Querying a session that does not exist OR belongs to another candidate returns an identical `404 NotFoundException("Interview session not found")`. This prevents session ID enumeration.

---

## 5. Lifecycle & Execution Engine (Milestone 4A.1 Design)

### Assessment Triggering Rules
1. **Immediate Fire-and-Forget**:
   - Triggered **strictly after** the session transition to `COMPLETION_PENDING` is committed to PostgreSQL.
   - Covered paths:
     - Natural final-question completion (`submitAnswer` when `isFinished === true`).
     - Voluntary completion (`completeSession` after >= 5 minutes).
     - Authoritative deadline completion (`completeSession` or lazy check past `deadlineAt`).
   - Trigger is asynchronous (`void assessSessionAutomatically().catch(...)`); candidate HTTP response is **never blocked**.
   - Triggers **only** for `RESUME_ONLY` sessions. `RECRUITER_L1` sessions remain recruiter-triggered on demand.
2. **Scheduler Reconciliation Worker** (`CandidateAiInterviewAssessmentSchedulerService`):
   - Periodic cron interval: every 60 seconds (default).
   - Queries bounded batch of up to 5 sessions in `COMPLETION_PENDING` where `mode = RESUME_ONLY`, `assessment = null`, and `updatedAt <= NOW() - 5s`.
   - Multi-replica safe via `maintenance_leases` table.
   - In-process safe via immediate `isSweepInProgress` lock.
3. **Safe Empty-Evidence Handling**:
   - If a session reaches `COMPLETION_PENDING` without server-captured answer evidence (e.g. silent candidate who let deadline expire), the backend deterministically persists an assessment with `status: FAILED` and transitions the session to `COMPLETED`.
   - **Guarantees**: No fabricated reports and no infinite scheduler retry loops.
4. **Concurrency & Idempotency**:
   - In-flight promises coalesced in-memory via `inFlightAssessments` Map.
   - Multi-replica execution coordinated via PostgreSQL `ai_assessment_claim:${sessionId}` lease.
   - Database `P2002` unique constraint on `aiInterviewSessionId` prevents duplicate assessments if a race occurs.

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
*Expected: 117 tests passing across 3 test suites.*

### Backend Type Check
```powershell
cd backend
npx tsc --noEmit
```
*Expected: Exit code 0, 0 errors.*

### Frontend Unit Tests
```powershell
cd frontend
npx vitest run src/portals/candidate/pages/workspace/AiInterviewPage.test.tsx
```
*Expected: 19 tests passing.*

### Frontend Type Check
```powershell
cd frontend
npx tsc --noEmit
```
*Expected: Exit code 0, 0 errors.*

---

## 8. Completed Milestones & Status

| Milestone | Description | Status |
| --- | --- | --- |
| **Milestone 1** | Session foundation, durations, authoritative server timer | Complete |
| **Milestone 2A-2C** | Recruiter invitations inbox, job snapshots, tokenized acceptance | Complete |
| **Milestone 3A-3C** | Voice audio answering, STT transcription, adaptive follow-ups, answer artifacts | Complete |
| **Milestone 3D** | Private R2 video recording, consent auditing, scheduled cleanup | Complete |
| **Prompt 1 / 1.2** | Core AI assessment engine, prompt grounding, answer evidence integrity | Complete |
| **Milestone 4A** | Candidate improvement report frontend integration & 5-state UI | Complete |
| **Milestone 4A.1** | Reliable candidate report generation: server-side auto-trigger for `RESUME_ONLY`, reconciliation scheduler, typed report availability contract, zero leakage | **Complete & Verified** |

### Next Steps (Future Milestones)
- **Milestone 4B**: Recruiter ATS integration for reviewing `RECRUITER_L1` assessments, side-by-side competency comparisons, and hiring workflow transitions.
- **Milestone 4C**: Asynchronous email / in-app notifications when an improvement report or recruiter assessment becomes ready.
