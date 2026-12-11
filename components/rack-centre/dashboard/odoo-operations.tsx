import { getTenantContext } from "@/lib/auth/session";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { formatSyncStatus } from "@/lib/integrations/odoo/odoo-sync-status";
import { readOutboundSummary } from "@/lib/rack-centre/odoo-outbound.service";
import { listOdooSyncRuns } from "@/lib/services/odoo-sync.service";

import { OdooSyncPanel } from "./odoo-sync-panel";

export async function OdooOperations() {
  const ctx = await getTenantContext();
  if (!ctx) {
    return null;
  }

  try {
    const [runs, outbound] = await Promise.all([
      listOdooSyncRuns(ctx),
      readOutboundSummary(ctx.organizationId),
    ]);
    const latest = runs.items.find((run) => run.finishedAt) ?? runs.items[0] ?? null;
    return (
      <>
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Sync history</h2>
              <p>Import runs, including abandoned and failed runs.</p>
            </div>
          </div>
          {runs.items.length === 0 ? (
            <p className="empty">No import has been started.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>STATUS</th>
                    <th>STARTED</th>
                    <th>FINISHED</th>
                    <th>SEEN</th>
                    <th>CREATED</th>
                    <th>UPDATED</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.items.map((run) => (
                    <tr key={run.id}>
                      <td>{formatSyncStatus(run.status)}</td>
                      <td>{formatDisplayDateTime(run.startedAt) ?? "—"}</td>
                      <td>{formatDisplayDateTime(run.finishedAt) ?? "—"}</td>
                      <td>{run.requestsSeen}</td>
                      <td>{run.requestsCreated}</td>
                      <td>{run.requestsUpdated}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <OdooSyncPanel
          outbound={outbound}
          lastInbound={
            latest?.finishedAt
              ? formatDisplayDateTime(latest.finishedAt) ?? "No completed import"
              : "No completed import"
          }
          note="Outbound mode, retries, and the import history stay on this page."
        />
      </>
    );
  } catch {
    return null;
  }
}
