import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import { getDeviceIntegrationStatus } from "@/lib/devices/device-status.service";

export const GET = withTenant(async (_request, ctx) => {
  const status = await getDeviceIntegrationStatus(ctx);
  return success(status);
});
