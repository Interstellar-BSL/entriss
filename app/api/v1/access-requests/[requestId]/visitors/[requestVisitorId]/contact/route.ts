import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { saveRequestVisitorEmail } from "@/lib/rack-centre/visitor-contact";

export const POST = withTenantParams<{ requestId: string; requestVisitorId: string }>(
  async (request, ctx, { requestId, requestVisitorId }) => {
    const body = (await request.json().catch(() => null)) as { email?: string } | null;
    const saved = await saveRequestVisitorEmail(ctx, requestId, requestVisitorId, body?.email ?? "");
    return success(saved);
  },
);
