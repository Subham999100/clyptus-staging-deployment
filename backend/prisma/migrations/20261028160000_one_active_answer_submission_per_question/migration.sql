-- At most one answer per interview question may be waiting for or undergoing transcription.
-- Concurrent replacement submissions (or a retry racing a new recording) for the same
-- question are rejected by the database instead of producing duplicate active rows.
-- Prisma cannot express partial unique indexes, so this index lives only in SQL
-- (same pattern as ai_interview_sessions_active_candidate_idx).
--
-- Pre-deployment check (must return 0 rows, otherwise resolve duplicates first):
--   SELECT "aiInterviewSessionId", "questionId", count(*)
--   FROM "ai_interview_answer_submissions"
--   WHERE "status" IN ('RECEIVED', 'PROCESSING')
--   GROUP BY 1, 2 HAVING count(*) > 1;
CREATE UNIQUE INDEX "ai_interview_answer_submissions_one_active_per_question_idx"
ON "ai_interview_answer_submissions" ("aiInterviewSessionId", "questionId")
WHERE "status" IN ('RECEIVED', 'PROCESSING');
