import { z } from "zod";

import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { assignBioStarCard } from "@/lib/services/biostar-sync.service";

const bodySchema = z.object({
  visitorId: z.string().min(1),
  visitId: z.string().min(1),
  accessCardId: z.string().min(1).optional(),
});

export const POST = withTenant(async (request, ctx) => {
  const json = await request.json();
  const body = bodySchema.parse(json);
  const result = await assignBioStarCard(ctx, body);
  return success(result);
});
