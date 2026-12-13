-- Odoo API v2.0: visitor write ids, inbound watermark, expanded outbound events

ALTER TABLE "organization_settings"
ADD COLUMN IF NOT EXISTS "odooInboundWatermark" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "odooLastInboundSyncAt" TIMESTAMP(3);

ALTER TABLE "odoo_request_visitors"
ADD COLUMN IF NOT EXISTS "odooVisitorId" VARCHAR(64),
ADD COLUMN IF NOT EXISTS "externalRef" VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS "odoo_request_visitors_organizationId_odooVisitorId_key"
ON "odoo_request_visitors"("organizationId", "odooVisitorId");

CREATE INDEX IF NOT EXISTS "odoo_request_visitors_organizationId_externalRef_idx"
ON "odoo_request_visitors"("organizationId", "externalRef");

ALTER TABLE "odoo_outbound_events"
ADD COLUMN IF NOT EXISTS "requestVisitorId" TEXT,
ADD COLUMN IF NOT EXISTS "correlationId" VARCHAR(80),
ADD COLUMN IF NOT EXISTS "odooAcknowledgment" JSONB;

DO $$ BEGIN
  ALTER TYPE "OdooOutboundEventType" ADD VALUE 'VISITOR_UPDATED';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "OdooOutboundEventType" ADD VALUE 'CARD_ISSUED';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE "OdooOutboundEventType" ADD VALUE 'CARD_RETURNED';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
