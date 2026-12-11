-- Abandoned syncs, and a timestamp that moves only when import progress is recorded.

ALTER TYPE "OdooSyncStatus" ADD VALUE IF NOT EXISTS 'ABANDONED';

ALTER TABLE "odoo_sync_runs"
  ADD COLUMN IF NOT EXISTS "lastProgressAt" TIMESTAMP(3);
