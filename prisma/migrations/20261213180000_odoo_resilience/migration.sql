-- P10: Odoo connectivity state and resilience worker lock fields

ALTER TABLE "organization_settings"
ADD COLUMN IF NOT EXISTS "odooConnectivityState" VARCHAR(20) NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN IF NOT EXISTS "odooLastReachableAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "odooLastProbeAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "odooLastConnectivityError" TEXT,
ADD COLUMN IF NOT EXISTS "odooWorkerLockUntil" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "odooWorkerLockToken" VARCHAR(64),
ADD COLUMN IF NOT EXISTS "odooWorkerBackoffUntil" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "odooWorkerFailureStreak" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "odooLastRecoveryAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "odooLastRecoveryStatus" VARCHAR(40);
