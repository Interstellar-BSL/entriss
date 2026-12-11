ALTER TABLE "organization_settings"
ADD COLUMN IF NOT EXISTS "odooOutboundMode" VARCHAR(20) NOT NULL DEFAULT 'SIMULATED';

DO $$ BEGIN
  CREATE TYPE "OdooOutboundMode" AS ENUM ('SIMULATED', 'LIVE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OdooOutboundEventType" AS ENUM ('VISITOR_ADDED', 'CHECK_IN', 'CHECK_OUT');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OdooOutboundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "odoo_outbound_events" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "eventType" "OdooOutboundEventType" NOT NULL,
  "status" "OdooOutboundStatus" NOT NULL DEFAULT 'PENDING',
  "mode" "OdooOutboundMode" NOT NULL DEFAULT 'SIMULATED',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "retryable" BOOLEAN NOT NULL DEFAULT true,
  "accessRequestId" TEXT,
  "visitorId" TEXT,
  "visitId" TEXT,
  "reference" VARCHAR(128),
  "payload" JSONB NOT NULL,
  "response" JSONB,
  "errorSummary" TEXT,
  "lastAttemptAt" TIMESTAMP(3),
  "nextAttemptAt" TIMESTAMP(3),
  "succeededAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "odoo_outbound_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "odoo_outbound_events_organizationId_idempotencyKey_key"
ON "odoo_outbound_events"("organizationId", "idempotencyKey");

CREATE INDEX IF NOT EXISTS "odoo_outbound_events_organizationId_status_nextAttemptAt_idx"
ON "odoo_outbound_events"("organizationId", "status", "nextAttemptAt");

CREATE INDEX IF NOT EXISTS "odoo_outbound_events_organizationId_createdAt_idx"
ON "odoo_outbound_events"("organizationId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "odoo_outbound_events"
  ADD CONSTRAINT "odoo_outbound_events_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
