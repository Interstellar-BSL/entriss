ALTER TABLE "email_delivery_logs"
ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "preCheckInId" TEXT;

CREATE INDEX IF NOT EXISTS "email_delivery_logs_organizationId_preCheckInId_idx"
ON "email_delivery_logs" ("organizationId", "preCheckInId");
