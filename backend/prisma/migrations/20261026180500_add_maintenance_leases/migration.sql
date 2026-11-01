-- CreateTable
CREATE TABLE IF NOT EXISTS "maintenance_leases" (
    "key" VARCHAR(100) NOT NULL,
    "owner_token" VARCHAR(100) NOT NULL,
    "acquired_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_leases_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "maintenance_leases_expires_at_idx" ON "maintenance_leases"("expires_at");
