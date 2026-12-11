import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { readVisitorMix } from "@/lib/rack-centre/visitor-mix";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { requirePermission } from "@/lib/tenant/tenant-context";

export const GET = withTenant(async (_request, ctx) => {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  return success(await readVisitorMix(ctx.organizationId));
});
