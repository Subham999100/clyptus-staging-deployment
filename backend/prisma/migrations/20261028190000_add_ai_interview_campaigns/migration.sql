-- Milestone 2: recruiter AI interview campaigns and shareable invitation links.
-- Standalone campaigns need no Job/Application. Job-linked invitations are grouped into one JOB
-- campaign per (organisation, job), backfilled below for existing rows.

-- CreateEnum
CREATE TYPE "AiInterviewCampaignSource" AS ENUM ('STANDALONE', 'JOB');

-- CreateEnum
CREATE TYPE "AiInterviewCampaignStatus" AS ENUM ('ACTIVE', 'CLOSED');

-- AlterTable
ALTER TABLE "ai_interview_invitations" ADD COLUMN     "campaignId" TEXT,
ADD COLUMN     "claimedAt" TIMESTAMP(3),
ADD COLUMN     "linkNumber" INTEGER,
ADD COLUMN     "tokenCiphertext" TEXT,
ADD COLUMN     "tokenHash" TEXT,
ALTER COLUMN "jobId" DROP NOT NULL,
ALTER COLUMN "applicationId" DROP NOT NULL,
ALTER COLUMN "candidateEmail" DROP NOT NULL,
ALTER COLUMN "jobSnapshot" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ai_interview_campaigns" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "source" "AiInterviewCampaignSource" NOT NULL DEFAULT 'STANDALONE',
    "jobId" TEXT,
    "title" TEXT NOT NULL,
    "jobSnapshot" JSONB NOT NULL,
    "selectedDurationSeconds" INTEGER NOT NULL DEFAULT 1200,
    "linkExpiresInDays" INTEGER,
    "status" "AiInterviewCampaignStatus" NOT NULL DEFAULT 'ACTIVE',
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_interview_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_interview_campaigns_organisationId_status_createdAt_idx" ON "ai_interview_campaigns"("organisationId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ai_interview_campaigns_organisationId_jobId_key" ON "ai_interview_campaigns"("organisationId", "jobId");

-- CreateIndex
CREATE UNIQUE INDEX "ai_interview_invitations_tokenHash_key" ON "ai_interview_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "ai_interview_invitations_campaignId_status_idx" ON "ai_interview_invitations"("campaignId", "status");

-- AddForeignKey
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "ai_interview_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_campaigns" ADD CONSTRAINT "ai_interview_campaigns_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_campaigns" ADD CONSTRAINT "ai_interview_campaigns_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_interview_campaigns" ADD CONSTRAINT "ai_interview_campaigns_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Every invitation is either job-linked (job + application) or a campaign link (token + campaign).
ALTER TABLE "ai_interview_invitations" ADD CONSTRAINT "ai_interview_invitations_job_or_link_check"
CHECK (
  ("jobId" IS NOT NULL AND "applicationId" IS NOT NULL)
  OR ("tokenHash" IS NOT NULL AND "campaignId" IS NOT NULL)
);

-- A candidate may hold at most one live (pending or accepted) link per campaign: no retakes by
-- claiming a second link. Revoked, declined or expired links do not block a fresh link.
CREATE UNIQUE INDEX "ai_interview_invitations_one_live_link_per_candidate_idx"
ON "ai_interview_invitations" ("campaignId", "candidateProfileId")
WHERE "tokenHash" IS NOT NULL
  AND "candidateProfileId" IS NOT NULL
  AND "status" IN ('PENDING', 'ACCEPTED');

-- Link numbers are unique within a campaign.
CREATE UNIQUE INDEX "ai_interview_invitations_campaign_link_number_idx"
ON "ai_interview_invitations" ("campaignId", "linkNumber")
WHERE "linkNumber" IS NOT NULL;

-- Backfill: one JOB campaign per (organisation, job) for existing job-linked invitations, using the
-- earliest invitation's frozen snapshot, duration and inviter.
INSERT INTO "ai_interview_campaigns" (
  "id", "organisationId", "createdById", "source", "jobId", "title", "jobSnapshot",
  "selectedDurationSeconds", "status", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  first_invitation."organisationId",
  first_invitation."invitedById",
  'JOB',
  first_invitation."jobId",
  COALESCE(job."title", first_invitation."jobSnapshot"->>'title', 'Job interview'),
  first_invitation."jobSnapshot",
  first_invitation."selectedDurationSeconds",
  'ACTIVE',
  first_invitation."createdAt",
  CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT ON ("organisationId", "jobId") *
  FROM "ai_interview_invitations"
  WHERE "jobId" IS NOT NULL
  ORDER BY "organisationId", "jobId", "createdAt" ASC
) AS first_invitation
LEFT JOIN "jobs" AS job ON job."id" = first_invitation."jobId";

UPDATE "ai_interview_invitations" AS invitation
SET "campaignId" = campaign."id"
FROM "ai_interview_campaigns" AS campaign
WHERE campaign."source" = 'JOB'
  AND campaign."organisationId" = invitation."organisationId"
  AND campaign."jobId" = invitation."jobId"
  AND invitation."campaignId" IS NULL;
