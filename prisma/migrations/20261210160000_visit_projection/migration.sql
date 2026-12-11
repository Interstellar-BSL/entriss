-- Optional Rack Centre fallbacks used when an imported request has no Entriss branch or host.

ALTER TABLE "organization_settings"
  ADD COLUMN IF NOT EXISTS "rackCentreFallbackBranchId" TEXT,
  ADD COLUMN IF NOT EXISTS "rackCentreFallbackHostMemberId" TEXT;
