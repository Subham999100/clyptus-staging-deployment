-- CreateTable
CREATE TABLE "candidate_saved_jobs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_saved_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "data" JSONB,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "candidate_saved_jobs_userId_jobId_key" ON "candidate_saved_jobs"("userId", "jobId");

-- CreateIndex
CREATE INDEX "candidate_saved_jobs_userId_createdAt_idx" ON "candidate_saved_jobs"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "candidate_saved_jobs_jobId_idx" ON "candidate_saved_jobs"("jobId");

-- CreateIndex
CREATE INDEX "candidate_notifications_userId_createdAt_idx" ON "candidate_notifications"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "candidate_notifications_userId_readAt_idx" ON "candidate_notifications"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "candidate_saved_jobs" ADD CONSTRAINT "candidate_saved_jobs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_saved_jobs" ADD CONSTRAINT "candidate_saved_jobs_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_notifications" ADD CONSTRAINT "candidate_notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
