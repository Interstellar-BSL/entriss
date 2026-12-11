import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { getVisitorIdentity } from "@/lib/rack-centre/identity.service";

export const GET = withTenantParams<{ id: string }>(async (_request, ctx, { id }) => {
  return success(await getVisitorIdentity(ctx, id));
});
