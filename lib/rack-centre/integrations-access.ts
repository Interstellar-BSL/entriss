import { redirect } from "next/navigation";

import { getSessionUser, getTenantContext } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import type { TenantContext } from "@/lib/tenant/tenant-context";

export async function requireIntegrationsAccess(): Promise<
  | { denied: true }
  | {
      denied: false;
      ctx: TenantContext;
      canRead: boolean;
      canSync: boolean;
      canManageDevices: boolean;
    }
> {
  const user = await getSessionUser();
  const rackCentre = user?.organizationId
    ? await isRackCentrePocEnabled(user.organizationId)
    : false;
  if (!rackCentre) {
    redirect("/");
  }

  const permissions = user?.permissions ?? [];
  const canRead = permissions.includes(PERMISSIONS.INTEGRATION_READ);
  const canSync = permissions.includes(PERMISSIONS.INTEGRATION_SYNC);
  if (!canRead && !canSync) {
    return { denied: true };
  }

  const ctx = await getTenantContext();
  if (!ctx) {
    redirect("/");
  }

  return {
    denied: false,
    ctx,
    canRead,
    canSync,
    canManageDevices: canRead || canSync,
  };
}
