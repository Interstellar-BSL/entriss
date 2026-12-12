import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listVisitRegister } from "@/lib/rack-centre/visit-register.service";
import { parseVisitRegisterQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseVisitRegisterQuery(new URL(request.url));
  return success(await listVisitRegister(ctx, query));
});
