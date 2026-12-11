import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { addVisitorToAccessRequest } from "@/lib/rack-centre/batch-registration.service";

export const POST = withTenantParams<{ requestId: string }>(
  async (request, ctx, { requestId }) => {
    const body = await request.json().catch(() => null);
    const added = await addVisitorToAccessRequest(ctx, requestId, body);
    return success({ visitor: added });
  },
);
