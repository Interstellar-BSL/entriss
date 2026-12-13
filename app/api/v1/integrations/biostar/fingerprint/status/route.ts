import { z } from "zod";

import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import {
  assessBioStarFingerprintEnrollmentPath,
  reconcileBioStarFingerprintEnrollment,
} from "@/lib/services/biostar-fingerprint.service";

const querySchema = z.object({
  visitorId: z.string().min(1).optional(),
});

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const query = querySchema.parse({
    visitorId: url.searchParams.get("visitorId") ?? undefined,
  });
  const assessment = await assessBioStarFingerprintEnrollmentPath(ctx, {
    visitorId: query.visitorId,
  });
  const reconcile = query.visitorId
    ? await reconcileBioStarFingerprintEnrollment(ctx, query.visitorId)
    : null;
  return success({ assessment, reconcile });
});
