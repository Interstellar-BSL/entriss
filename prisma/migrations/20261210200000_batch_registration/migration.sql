-- Visitors added on an approved request inside Rack Centre. Odoo is not updated.

ALTER TABLE "odoo_request_visitors"
  ADD COLUMN IF NOT EXISTS "addedLocally" BOOLEAN NOT NULL DEFAULT false;

DO $$ BEGIN
  CREATE TYPE "RegistrationExceptionStatus" AS ENUM ('ADDED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "registration_exceptions" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "accessRequestId" TEXT NOT NULL,
  "visitorId" TEXT NOT NULL,
  "requestVisitorId" TEXT NOT NULL,
  "visitId" TEXT,
  "createdById" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "designation" VARCHAR(120),
  "status" "RegistrationExceptionStatus" NOT NULL DEFAULT 'ADDED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "registration_exceptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "registration_exceptions_requestVisitorId_key"
  ON "registration_exceptions"("requestVisitorId");
CREATE INDEX IF NOT EXISTS "registration_exceptions_organizationId_accessRequestId_idx"
  ON "registration_exceptions"("organizationId", "accessRequestId");
CREATE INDEX IF NOT EXISTS "registration_exceptions_organizationId_visitorId_idx"
  ON "registration_exceptions"("organizationId", "visitorId");

DO $$ BEGIN
  ALTER TABLE "registration_exceptions"
    ADD CONSTRAINT "registration_exceptions_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "registration_exceptions"
    ADD CONSTRAINT "registration_exceptions_accessRequestId_fkey"
    FOREIGN KEY ("accessRequestId") REFERENCES "odoo_access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "registration_exceptions"
    ADD CONSTRAINT "registration_exceptions_visitorId_fkey"
    FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "registration_exceptions"
    ADD CONSTRAINT "registration_exceptions_requestVisitorId_fkey"
    FOREIGN KEY ("requestVisitorId") REFERENCES "odoo_request_visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "registration_exceptions"
    ADD CONSTRAINT "registration_exceptions_visitId_fkey"
    FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "registration_exceptions"
    ADD CONSTRAINT "registration_exceptions_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
