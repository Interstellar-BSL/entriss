import { z } from "zod";

import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { enrollVisitorFingerprintIntoBioStar } from "@/lib/services/biostar-fingerprint.service";

const bodySchema = z.object({
  visitorId: z.string().min(1),
  visitId: z.string().min(1),
  consentConfirmed: z.boolean(),
  deviceId: z.string().min(1).optional(),
});

export const POST = withTenant(async (request, ctx) => {
  const json = await request.json();
  const body = bodySchema.parse(json);
  const result = await enrollVisitorFingerprintIntoBioStar(ctx, body);
  return success(result);
});
