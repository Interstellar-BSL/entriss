import { IntegrationsBoard } from "@/components/rack-centre/integrations/integrations-board";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { requireIntegrationsAccess } from "@/lib/rack-centre/integrations-access";
import { loadIntegrationsBoard } from "@/lib/rack-centre/integrations-board";

export default async function IntegrationsRoutePage() {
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

  const board = await loadIntegrationsBoard(access.ctx);

  return (
    <RackCentreScreen section="Insights" title="Integrations">
      <IntegrationsBoard board={board.model} />
    </RackCentreScreen>
  );
}
