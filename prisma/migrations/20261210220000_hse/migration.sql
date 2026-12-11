ALTER TABLE "organization_settings"
ADD COLUMN IF NOT EXISTS "hseRequired" BOOLEAN NOT NULL DEFAULT false;

DO $$ BEGIN
  CREATE TYPE "HseStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'EXPIRED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "HseSource" AS ENUM ('PRE_CHECK_IN', 'STAFF', 'OVERRIDE', 'SYSTEM');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "hse_requirements" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "code" VARCHAR(64) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "courseVersion" VARCHAR(40) NOT NULL,
  "validityDays" INTEGER NOT NULL DEFAULT 365,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "siteId" TEXT,
  "passingScore" INTEGER,
  "contentKey" VARCHAR(200),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hse_requirements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "hse_completions" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "requirementId" TEXT NOT NULL,
  "visitorId" TEXT NOT NULL,
  "visitId" TEXT,
  "status" "HseStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "courseVersion" VARCHAR(40) NOT NULL,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "completedById" TEXT,
  "source" "HseSource" NOT NULL DEFAULT 'PRE_CHECK_IN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "hse_completions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "hse_validities" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "completionId" TEXT NOT NULL,
  "validFrom" TIMESTAMP(3) NOT NULL,
  "validUntil" TIMESTAMP(3) NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "hse_validities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "hse_requirements_organizationId_code_key"
  ON "hse_requirements"("organizationId", "code");
CREATE INDEX IF NOT EXISTS "hse_requirements_organizationId_isActive_idx"
  ON "hse_requirements"("organizationId", "isActive");
CREATE INDEX IF NOT EXISTS "hse_completions_organizationId_status_idx"
  ON "hse_completions"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "hse_completions_organizationId_visitorId_createdAt_idx"
  ON "hse_completions"("organizationId", "visitorId", "createdAt");
CREATE INDEX IF NOT EXISTS "hse_completions_visitId_idx"
  ON "hse_completions"("visitId");
CREATE UNIQUE INDEX IF NOT EXISTS "hse_validities_completionId_key"
  ON "hse_validities"("completionId");
CREATE INDEX IF NOT EXISTS "hse_validities_organizationId_validUntil_idx"
  ON "hse_validities"("organizationId", "validUntil");

DO $$ BEGIN
  ALTER TABLE "hse_requirements"
    ADD CONSTRAINT "hse_requirements_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_completions"
    ADD CONSTRAINT "hse_completions_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_completions"
    ADD CONSTRAINT "hse_completions_requirementId_fkey"
    FOREIGN KEY ("requirementId") REFERENCES "hse_requirements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_completions"
    ADD CONSTRAINT "hse_completions_visitorId_fkey"
    FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_completions"
    ADD CONSTRAINT "hse_completions_visitId_fkey"
    FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_completions"
    ADD CONSTRAINT "hse_completions_completedById_fkey"
    FOREIGN KEY ("completedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_validities"
    ADD CONSTRAINT "hse_validities_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "hse_validities"
    ADD CONSTRAINT "hse_validities_completionId_fkey"
    FOREIGN KEY ("completionId") REFERENCES "hse_completions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
