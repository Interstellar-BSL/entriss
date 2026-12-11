import { redirect } from "next/navigation";

import { AuditLogPage } from "@/components/rack-centre/audit/audit-log-page";
import { getSessionUser } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PERMISSIONS } from "@/lib/rbac/permissions";

export default async function AuditRoutePage() {
  const user = await getSessionUser();
  const rackCentre = user?.organizationId
    ? await isRackCentrePocEnabled(user.organizationId)
    : false;
  const canRead = (user?.permissions ?? []).includes(PERMISSIONS.AUDIT_READ);

  if (!rackCentre || !canRead) {
    redirect("/");
  }

  return <AuditLogPage />;
}
