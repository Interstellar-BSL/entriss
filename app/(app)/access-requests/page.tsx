import { AccessRequestsPage } from "@/components/rack-centre/access-requests/access-requests-page";
import { OdooOperations } from "@/components/rack-centre/dashboard/odoo-operations";
import { getSessionUser } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PERMISSIONS } from "@/lib/rbac/permissions";

export default async function AccessRequestsRoutePage() {
  const user = await getSessionUser();
  const rackCentre = user?.organizationId
    ? await isRackCentrePocEnabled(user.organizationId)
    : false;
  const canSync =
    rackCentre &&
    (user?.permissions ?? []).includes(PERMISSIONS.INTEGRATION_SYNC);

  return (
    <>
      <AccessRequestsPage canSync={canSync} />
      {rackCentre ? <OdooOperations /> : null}
    </>
  );
}
