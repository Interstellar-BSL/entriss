-- Rack Centre access-window grace and a window on each request visitor

ALTER TABLE "organization_settings"
  ADD COLUMN IF NOT EXISTS "earlyArrivalGraceMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lateArrivalGraceMinutes" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "odoo_request_visitors"
  ADD COLUMN IF NOT EXISTS "windowStart" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "windowEnd" TIMESTAMP(3);

UPDATE "odoo_request_visitors" AS link
SET
  "windowStart" = request."windowStart",
  "windowEnd" = request."windowEnd"
FROM "odoo_access_requests" AS request
WHERE link."accessRequestId" = request."id"
  AND link."windowStart" IS NULL
  AND link."windowEnd" IS NULL;
