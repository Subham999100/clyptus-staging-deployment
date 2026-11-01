-- Links recruiter-started conversations to subsequent candidate replies.
ALTER TABLE "candidate_messages" ADD COLUMN "threadKey" TEXT;
CREATE INDEX "candidate_messages_organisationId_candidateId_threadKey_idx" ON "candidate_messages" ("organisationId", "candidateId", "threadKey");

-- One-time paid access for the current uploaded video (per organisation).
CREATE TABLE "recruiter_video_unlocks" (
  "id" TEXT NOT NULL,
  "organisationId" TEXT NOT NULL,
  "videoProfileId" TEXT NOT NULL,
  "unlockedById" TEXT NOT NULL,
  "tokensSpent" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recruiter_video_unlocks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "recruiter_video_unlocks_organisationId_videoProfileId_key" ON "recruiter_video_unlocks"("organisationId", "videoProfileId");
CREATE INDEX "recruiter_video_unlocks_unlockedById_idx" ON "recruiter_video_unlocks"("unlockedById");
ALTER TABLE "recruiter_video_unlocks" ADD CONSTRAINT "recruiter_video_unlocks_videoProfileId_fkey"
  FOREIGN KEY ("videoProfileId") REFERENCES "candidate_video_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
