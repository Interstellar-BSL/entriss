import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { testBioStarConnection } from "@/lib/services/biostar-sync.service";

export const POST = withTenant(async (_request, ctx) => {
  const result = await testBioStarConnection(ctx);
  return success(result);
});
