-- Create partial unique index ensuring at most one active (READY or IN_PROGRESS) interview session per candidate
CREATE UNIQUE INDEX "ai_interview_sessions_active_candidate_idx"
ON "ai_interview_sessions" ("candidateProfileId")
WHERE "status" IN ('READY', 'IN_PROGRESS');