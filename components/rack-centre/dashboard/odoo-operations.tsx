import type { ReactNode } from "react";

import { getTenantContext } from "@/lib/auth/session";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { formatSyncStatus } from "@/lib/integrations/odoo/odoo-sync-status";
import { readOutboundSummary } from "@/lib/rack-centre/odoo-outbound.service";
import { listOdooSyncRuns } from "@/lib/services/odoo-sync.service";

import { OdooSyncPanel } from "./odoo-sync-panel";

export async function OdooOperations({ importControl }: { importControl?: ReactNode }) {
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
    const lastImport = latest?.finishedAt
      ? formatDisplayDateTime(latest.finishedAt)
      : null;
    return (
      <>
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Import</h2>
              <p>
                {lastImport
                  ? `Approved requests pulled from Odoo. Last completed import ${lastImport}.`
                  : "Approved requests pulled from Odoo. No completed import yet."}
              </p>
            </div>
          </div>
          {importControl}
          {runs.items.length === 0 ? (
            <div className="rc-empty">
              <strong>No import has been started</strong>
              <p>Run sync to pull approved access requests into this workspace.</p>
            </div>
          ) : (
            <div className="table-wrap table-fit">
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
                      <td>
                        <span
                          className={`badge ${
                            run.status === "SUCCEEDED"
                              ? "positive"
                              : run.status === "FAILED"
                                ? "danger"
                                : run.status === "RUNNING" || run.status === "PARTIAL"
                                  ? "warning"
                                  : ""
                          }`.trim()}
                        >
                          <span className="badge-dot" />
                          {formatSyncStatus(run.status)}
                        </span>
                      </td>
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
          note="Visit movements recorded for this workspace. Odoo remains the source for approved requests."
        />
      </>
    );
  } catch {
    return null;
  }
}
