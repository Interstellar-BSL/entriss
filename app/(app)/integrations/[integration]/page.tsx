import { notFound } from "next/navigation";

import { IntegrationRecord } from "@/components/rack-centre/integrations/integration-record";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { requireIntegrationsAccess } from "@/lib/rack-centre/integrations-access";
import { isIntegrationKey } from "@/lib/rack-centre/integrations-board-model";

export default async function IntegrationDetailRoute({
  params,
}: {
  params: Promise<{ integration: string }>;
}) {
  const { integration } = await params;
  if (!isIntegrationKey(integration)) {
    notFound();
  }

  const access = await requireIntegrationsAccess();
  if (access.denied) {
    return (
      <RackCentreScreen section="Insights" title="Integrations">
        <p className="notice" role="status">
          You do not have permission to view integrations for this workspace.
        </p>
      </RackCentreScreen>
    );
  }

  return (
    <IntegrationRecord
      integration={integration}
      ctx={access.ctx}
      canSync={access.canSync}
      canRead={access.canRead}
      canManageDevices={access.canManageDevices}
    />
  );
}
