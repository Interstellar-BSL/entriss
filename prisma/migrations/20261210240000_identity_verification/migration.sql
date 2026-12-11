ALTER TABLE "organization_settings"
ADD COLUMN IF NOT EXISTS "identityVerificationRequired" BOOLEAN NOT NULL DEFAULT false;

DO $$ BEGIN
  CREATE TYPE "IdentityVerificationStatus" AS ENUM (
    'NOT_STARTED',
    'PENDING',
    'VERIFIED',
    'FAILED',
    'MANUAL_REVIEW'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "identity_verifications" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "visitorId" TEXT NOT NULL,
  "visitId" TEXT,
  "provider" VARCHAR(40) NOT NULL DEFAULT 'Prembly',
  "status" "IdentityVerificationStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "reference" VARCHAR(80),
  "checkedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "identity_verifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "identity_verifications_organizationId_visitorId_key"
ON "identity_verifications"("organizationId", "visitorId");

CREATE INDEX IF NOT EXISTS "identity_verifications_organizationId_status_idx"
ON "identity_verifications"("organizationId", "status");

DO $$ BEGIN
  ALTER TABLE "identity_verifications"
  ADD CONSTRAINT "identity_verifications_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "identity_verifications"
  ADD CONSTRAINT "identity_verifications_visitorId_fkey"
  FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
