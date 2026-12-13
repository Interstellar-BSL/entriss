import { z } from "zod";

import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { completeHidCaptureBioStarSync } from "@/lib/services/biostar-capture-sync.service";

const bodySchema = z.object({
  visitorId: z.string().min(1),
  visitId: z.string().min(1),
  consentConfirmed: z.boolean(),
  captureSucceeded: z.boolean(),
  captureCode: z.string().nullable().optional(),
  captureMessage: z.string().nullable().optional(),
  discardedPayloadLength: z.number().int().nonnegative().nullable().optional(),
  sampleRef: z.string().nullable().optional(),
  provider: z.string().min(1).optional(),
});

export const POST = withTenant(async (request, ctx) => {
  const json = await request.json();
  const body = bodySchema.parse(json);
  const result = await completeHidCaptureBioStarSync(ctx, body);
  return success(result);
});
