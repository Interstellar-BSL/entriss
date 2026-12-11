-- Rack Centre pre-check-in: hashed invitation tokens, server drafts, completion QR

DO $$ BEGIN
  CREATE TYPE "PreCheckInStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'REVOKED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "pre_check_ins" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "accessRequestId" TEXT NOT NULL,
  "requestVisitorId" TEXT NOT NULL,
  "visitorId" TEXT NOT NULL,
  "tokenHash" VARCHAR(64) NOT NULL,
  "activeKey" VARCHAR(128),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "lastAccessedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "status" "PreCheckInStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "currentStep" INTEGER NOT NULL DEFAULT 0,
  "completionPercentage" INTEGER NOT NULL DEFAULT 0,
  "draftData" JSONB NOT NULL DEFAULT '{}',
  "lastSavedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "qrToken" TEXT,
  "qrExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "pre_check_ins_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "pre_check_ins_tokenHash_key" ON "pre_check_ins"("tokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "pre_check_ins_activeKey_key" ON "pre_check_ins"("activeKey");
CREATE UNIQUE INDEX IF NOT EXISTS "pre_check_ins_qrToken_key" ON "pre_check_ins"("qrToken");
CREATE INDEX IF NOT EXISTS "pre_check_ins_organizationId_status_idx" ON "pre_check_ins"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "pre_check_ins_organizationId_visitorId_idx" ON "pre_check_ins"("organizationId", "visitorId");
CREATE INDEX IF NOT EXISTS "pre_check_ins_accessRequestId_idx" ON "pre_check_ins"("accessRequestId");
CREATE INDEX IF NOT EXISTS "pre_check_ins_requestVisitorId_idx" ON "pre_check_ins"("requestVisitorId");

DO $$ BEGIN
  ALTER TABLE "pre_check_ins"
    ADD CONSTRAINT "pre_check_ins_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pre_check_ins"
    ADD CONSTRAINT "pre_check_ins_accessRequestId_fkey"
    FOREIGN KEY ("accessRequestId") REFERENCES "odoo_access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pre_check_ins"
    ADD CONSTRAINT "pre_check_ins_requestVisitorId_fkey"
    FOREIGN KEY ("requestVisitorId") REFERENCES "odoo_request_visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "pre_check_ins"
    ADD CONSTRAINT "pre_check_ins_visitorId_fkey"
    FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
