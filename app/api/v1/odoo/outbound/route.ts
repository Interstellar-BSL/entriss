import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { parseOutboundMode } from "@/lib/rack-centre/odoo-outbound";
import { getOutboundSummary, setOutboundMode } from "@/lib/rack-centre/odoo-outbound.service";
import { ServiceError } from "@/lib/services/errors";

export const GET = withTenant(async (_request, ctx) => {
  return success(await getOutboundSummary(ctx));
});

export const PATCH = withTenant(async (request, ctx) => {
  const body = (await request.json().catch(() => null)) as { mode?: unknown } | null;
  const mode = parseOutboundMode(body?.mode);
  if (!mode) {
    throw new ServiceError("VALIDATION", "Choose Simulated or Live.");
  }
  return success(await setOutboundMode(ctx, mode));
});
