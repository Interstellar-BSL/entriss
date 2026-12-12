import { redirect } from "next/navigation";

import { OdooOperations } from "@/components/rack-centre/dashboard/odoo-operations";
import { HidFingerprintLab } from "@/components/rack-centre/integrations/hid-fingerprint-lab";
import { OdooImportControl } from "@/components/rack-centre/integrations/odoo-import-control";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { getSessionUser } from "@/lib/auth/session";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PERMISSIONS } from "@/lib/rbac/permissions";

export default async function IntegrationsRoutePage() {
  const user = await getSessionUser();
  const rackCentre = user?.organizationId
    ? await isRackCentrePocEnabled(user.organizationId)
    : false;

  if (!rackCentre) {
    redirect("/");
  }

  const permissions = user?.permissions ?? [];
  const canSync = permissions.includes(PERMISSIONS.INTEGRATION_SYNC);
  const canManageDevices =
    permissions.includes(PERMISSIONS.INTEGRATION_READ) ||
    permissions.includes(PERMISSIONS.INTEGRATION_SYNC);

  return (
    <RackCentreScreen
      section="Insights"
      title="Integrations"
      description="Odoo import health, outbound events, and local HID fingerprint device tests for this workspace."
    >
      <div className="page-stack">
        <OdooOperations importControl={<OdooImportControl canSync={canSync} />} />
        {canManageDevices ? <HidFingerprintLab /> : null}
      </div>
    </RackCentreScreen>
  );
}
