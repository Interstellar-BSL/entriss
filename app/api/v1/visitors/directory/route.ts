import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listVisitorDirectory } from "@/lib/rack-centre/visitor-directory.service";
import { parseVisitorDirectoryQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseVisitorDirectoryQuery(new URL(request.url));
  return success(await listVisitorDirectory(ctx, query));
});
