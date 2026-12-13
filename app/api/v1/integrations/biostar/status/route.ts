import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { getBioStarIntegrationStatus } from "@/lib/services/biostar-sync.service";

export const GET = withTenant(async (_request, ctx) => {
  const status = await getBioStarIntegrationStatus(ctx);
  return success(status);
});
