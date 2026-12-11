import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { listVisitorPreCheckIns } from "@/lib/rack-centre/precheckin.service";

export const GET = withTenantParams<{ id: string }>(
  async (_request, ctx, { id }) => {
    const items = await listVisitorPreCheckIns(ctx, id);
    return success({ items });
  },
);
