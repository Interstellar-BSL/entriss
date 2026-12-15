import { z } from "zod";

import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import { recordKioskCheckInTiming } from "@/lib/rack-centre/operational-reports.service";

const bodySchema = z.object({
  visitId: z.string().min(1),
  durationMs: z.number().finite().nonnegative(),
  stage: z.string().min(1).max(80).optional(),
  preCheckInCompleted: z.boolean().optional(),
  returning: z.boolean().optional(),
  sessionId: z.string().max(120).nullable().optional(),
});

export const POST = withTenant(async (request, ctx) => {
  const body = bodySchema.parse(await request.json());
  const result = await recordKioskCheckInTiming(ctx, body);
  return success(result);
});
