import { z } from "zod";

import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import { verifyVisitorFingerprint } from "@/lib/devices/fingerprint.service";

const bodySchema = z.object({
  visitorId: z.string().min(1),
  visitId: z.string().min(1).nullable().optional(),
  clientSignals: z
    .object({
      readerPresent: z.boolean().optional(),
      driverInstalled: z.boolean().optional(),
      agentAvailable: z.boolean().optional(),
      webSdkLoaded: z.boolean().optional(),
      readerModel: z.string().nullable().optional(),
      lastError: z.string().nullable().optional(),
    })
    .optional(),
});

export const POST = withTenant(async (request, ctx) => {
  const body = bodySchema.parse(await request.json());
  const outcome = await verifyVisitorFingerprint(ctx, {
    visitorId: body.visitorId,
    visitId: body.visitId ?? null,
    clientSignals: body.clientSignals,
  });
  return success(outcome);
});
