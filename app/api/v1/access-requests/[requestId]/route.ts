import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { getAccessRequest } from "@/lib/services/access-request.service";

export const GET = withTenantParams<{ requestId: string }>(
  async (_request, ctx, { requestId }) => {
    const accessRequest = await getAccessRequest(ctx, requestId);
    return success({ accessRequest });
  },
);
