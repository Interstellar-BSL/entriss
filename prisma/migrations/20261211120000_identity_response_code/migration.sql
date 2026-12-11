ALTER TABLE "identity_verifications"
ADD COLUMN IF NOT EXISTS "responseCode" VARCHAR(8);
