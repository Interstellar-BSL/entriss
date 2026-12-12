import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { getRackCentreVisitDetail } from "@/lib/rack-centre/visit-detail.service";

export const GET = withTenantParams<{ visitId: string }>(async (_request, ctx, { visitId }) => {
  return success(await getRackCentreVisitDetail(ctx, visitId));
});