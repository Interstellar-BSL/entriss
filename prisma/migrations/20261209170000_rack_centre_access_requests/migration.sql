-- Rack Centre access-request foundation

ALTER TABLE "visitors"
  ADD COLUMN IF NOT EXISTS "odooPartnerId" VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS "visitors_organizationId_odooPartnerId_key"
  ON "visitors"("organizationId", "odooPartnerId");

ALTER TABLE "visits"
  ADD COLUMN IF NOT EXISTS "windowStart" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "windowEnd" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "odooAccessRequestId" TEXT;

CREATE INDEX IF NOT EXISTS "visits_organizationId_odooAccessRequestId_idx"
  ON "visits"("organizationId", "odooAccessRequestId");

DO $$ BEGIN
  CREATE TYPE "OdooSyncTrigger" AS ENUM ('POLL', 'MANUAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OdooSyncStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "AccessCardStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'UNKNOWN');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "IntegrationConnectionStatus" AS ENUM ('UNKNOWN', 'CONNECTED', 'DEGRADED', 'DISCONNECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "odoo_sync_runs" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "trigger" "OdooSyncTrigger" NOT NULL,
  "status" "OdooSyncStatus" NOT NULL DEFAULT 'RUNNING',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "requestsSeen" INTEGER NOT NULL DEFAULT 0,
  "requestsCreated" INTEGER NOT NULL DEFAULT 0,
  "requestsUpdated" INTEGER NOT NULL DEFAULT 0,
  "requestsUnchanged" INTEGER NOT NULL DEFAULT 0,
  "visitorsCreated" INTEGER NOT NULL DEFAULT 0,
  "visitorsMatched" INTEGER NOT NULL DEFAULT 0,
  "visitorsUpdated" INTEGER NOT NULL DEFAULT 0,
  "cardsCreated" INTEGER NOT NULL DEFAULT 0,
  "cardsUpdated" INTEGER NOT NULL DEFAULT 0,
  "visitsCreated" INTEGER NOT NULL DEFAULT 0,
  "visitsUpdated" INTEGER NOT NULL DEFAULT 0,
  "visitsBlocked" INTEGER NOT NULL DEFAULT 0,
  "errorSummary" TEXT,
  CONSTRAINT "odoo_sync_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "odoo_access_requests" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "odooId" VARCHAR(128) NOT NULL,
  "reference" VARCHAR(100),
  "companyName" VARCHAR(255),
  "hostLabel" VARCHAR(255),
  "hostMemberId" TEXT,
  "locationCode" VARCHAR(20),
  "branchId" TEXT,
  "windowStart" TIMESTAMP(3),
  "windowEnd" TIMESTAMP(3),
  "sourceStatus" VARCHAR(50),
  "sourceUpdatedAt" TIMESTAMP(3),
  "contentHash" VARCHAR(64),
  "lastSyncRunId" TEXT,
  "rawSnapshot" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "odoo_access_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "odoo_request_visitors" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "accessRequestId" TEXT NOT NULL,
  "visitorId" TEXT NOT NULL,
  "odooPartnerId" VARCHAR(128) NOT NULL,
  "visitId" TEXT,
  "sourceUpdatedAt" TIMESTAMP(3),
  "contentHash" VARCHAR(64),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "odoo_request_visitors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "access_cards" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "odooCardId" VARCHAR(128) NOT NULL,
  "visitorId" TEXT NOT NULL,
  "accessRequestId" TEXT,
  "cardNumber" VARCHAR(100) NOT NULL,
  "status" "AccessCardStatus" NOT NULL DEFAULT 'UNKNOWN',
  "validFrom" TIMESTAMP(3),
  "validTo" TIMESTAMP(3),
  "sourceUpdatedAt" TIMESTAMP(3),
  "contentHash" VARCHAR(64),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "access_cards_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "integration_connections" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "key" VARCHAR(50) NOT NULL,
  "status" "IntegrationConnectionStatus" NOT NULL DEFAULT 'UNKNOWN',
  "lastSuccessAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "integration_connections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "odoo_access_requests_organizationId_odooId_key"
  ON "odoo_access_requests"("organizationId", "odooId");
CREATE INDEX IF NOT EXISTS "odoo_access_requests_organizationId_sourceStatus_idx"
  ON "odoo_access_requests"("organizationId", "sourceStatus");
CREATE INDEX IF NOT EXISTS "odoo_access_requests_organizationId_createdAt_idx"
  ON "odoo_access_requests"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "odoo_access_requests_hostMemberId_idx"
  ON "odoo_access_requests"("hostMemberId");
CREATE INDEX IF NOT EXISTS "odoo_access_requests_branchId_idx"
  ON "odoo_access_requests"("branchId");
CREATE INDEX IF NOT EXISTS "odoo_access_requests_lastSyncRunId_idx"
  ON "odoo_access_requests"("lastSyncRunId");

CREATE UNIQUE INDEX IF NOT EXISTS "odoo_request_visitors_visitId_key"
  ON "odoo_request_visitors"("visitId");
CREATE UNIQUE INDEX IF NOT EXISTS "odoo_request_visitors_request_partner_key"
  ON "odoo_request_visitors"("organizationId", "accessRequestId", "odooPartnerId");
CREATE INDEX IF NOT EXISTS "odoo_request_visitors_organizationId_visitorId_idx"
  ON "odoo_request_visitors"("organizationId", "visitorId");
CREATE INDEX IF NOT EXISTS "odoo_request_visitors_accessRequestId_idx"
  ON "odoo_request_visitors"("accessRequestId");

CREATE UNIQUE INDEX IF NOT EXISTS "access_cards_organizationId_odooCardId_key"
  ON "access_cards"("organizationId", "odooCardId");
CREATE INDEX IF NOT EXISTS "access_cards_organizationId_visitorId_idx"
  ON "access_cards"("organizationId", "visitorId");
CREATE INDEX IF NOT EXISTS "access_cards_accessRequestId_idx"
  ON "access_cards"("accessRequestId");

CREATE UNIQUE INDEX IF NOT EXISTS "integration_connections_organizationId_key_key"
  ON "integration_connections"("organizationId", "key");
CREATE INDEX IF NOT EXISTS "integration_connections_organizationId_status_idx"
  ON "integration_connections"("organizationId", "status");

CREATE INDEX IF NOT EXISTS "odoo_sync_runs_organizationId_startedAt_idx"
  ON "odoo_sync_runs"("organizationId", "startedAt");
CREATE INDEX IF NOT EXISTS "odoo_sync_runs_organizationId_status_idx"
  ON "odoo_sync_runs"("organizationId", "status");

DO $$ BEGIN
  ALTER TABLE "odoo_sync_runs"
    ADD CONSTRAINT "odoo_sync_runs_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_access_requests"
    ADD CONSTRAINT "odoo_access_requests_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_access_requests"
    ADD CONSTRAINT "odoo_access_requests_hostMemberId_fkey"
    FOREIGN KEY ("hostMemberId") REFERENCES "organization_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_access_requests"
    ADD CONSTRAINT "odoo_access_requests_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_access_requests"
    ADD CONSTRAINT "odoo_access_requests_lastSyncRunId_fkey"
    FOREIGN KEY ("lastSyncRunId") REFERENCES "odoo_sync_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "visits"
    ADD CONSTRAINT "visits_odooAccessRequestId_fkey"
    FOREIGN KEY ("odooAccessRequestId") REFERENCES "odoo_access_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_request_visitors"
    ADD CONSTRAINT "odoo_request_visitors_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_request_visitors"
    ADD CONSTRAINT "odoo_request_visitors_accessRequestId_fkey"
    FOREIGN KEY ("accessRequestId") REFERENCES "odoo_access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_request_visitors"
    ADD CONSTRAINT "odoo_request_visitors_visitorId_fkey"
    FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "odoo_request_visitors"
    ADD CONSTRAINT "odoo_request_visitors_visitId_fkey"
    FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "access_cards"
    ADD CONSTRAINT "access_cards_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "access_cards"
    ADD CONSTRAINT "access_cards_visitorId_fkey"
    FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "access_cards"
    ADD CONSTRAINT "access_cards_accessRequestId_fkey"
    FOREIGN KEY ("accessRequestId") REFERENCES "odoo_access_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "integration_connections"
    ADD CONSTRAINT "integration_connections_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
