import type { ReactNode } from "react";

import { OdooConnectivityPanel } from "@/components/rack-centre/integrations/odoo-connectivity-panel";
import { getTenantContext } from "@/lib/auth/session";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { formatSyncStatus } from "@/lib/integrations/odoo/odoo-sync-status";
import { getOdooConnectivityView } from "@/lib/rack-centre/odoo-connectivity.service";
import {
  EMPTY_OUTBOUND_SUMMARY,
  readOutboundSummary,
} from "@/lib/rack-centre/odoo-outbound.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { listOdooSyncRuns } from "@/lib/services/odoo-sync.service";
import { hasPermission } from "@/lib/tenant/tenant-context";

import { OdooSyncPanel } from "./odoo-sync-panel";

export async function OdooOperations({ importControl }: { importControl?: ReactNode }) {
  const ctx = await getTenantContext();
  if (!ctx) {
    return null;
  }

  const canRead = hasPermission(ctx, PERMISSIONS.INTEGRATION_READ);
  const canSync = hasPermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  if (!canRead && !canSync) {
    return null;
  }

  const [runsResult, outboundResult, connectivityResult] = await Promise.allSettled([
    listOdooSyncRuns(ctx),
    readOutboundSummary(ctx.organizationId),
    getOdooConnectivityView(ctx.organizationId),
  ]);

  const runs = runsResult.status === "fulfilled" ? runsResult.value.items : [];
  const outbound =
    outboundResult.status === "fulfilled" ? outboundResult.value : EMPTY_OUTBOUND_SUMMARY;
  const connectivity = connectivityResult.status === "fulfilled" ? connectivityResult.value : null;
  const latest = runs.find((run) => run.finishedAt) ?? runs[0] ?? null;
  const lastImport = latest?.finishedAt ? formatDisplayDateTime(latest.finishedAt) : null;
  const lastSuccessfulInbound =
    connectivity?.lastSuccessfulInboundAt ?? lastImport;

  return (
    <section className="odoo-integration" aria-labelledby="odoo-integration-heading">
      <div className="page-head odoo-integration-head">
        <div>
          <div className="eyebrow">Integrations</div>
          <h2 id="odoo-integration-heading">Odoo</h2>
          <p className="page-desc">
            Inbound approved-request sync, outbound event delivery, and connection health for this
            workspace.
          </p>
        </div>
      </div>

      {connectivity ? (
        <OdooConnectivityPanel
          status={{
            ...connectivity,
            lastSuccessfulInboundAt: lastSuccessfulInbound,
          }}
          canProbe={canSync}
        />
      ) : (
        <p className="notice alert" role="status">
          Connectivity status could not be loaded.
        </p>
      )}

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2>Inbound sync</h2>
            <p>
              {connectivity?.operatingOnCachedData
                ? "Odoo temporarily unavailable. Showing last synchronized import history — not a fresh sync."
                : lastSuccessfulInbound
                  ? `Last successful inbound sync ${lastSuccessfulInbound}.`
                  : "No successful inbound sync recorded yet."}
            </p>
          </div>
        </div>
        {importControl}
        {runs.length === 0 ? (
          <div className="rc-empty">
            <strong>No sync history yet</strong>
            <p>Run sync to pull approved access requests into this workspace.</p>
          </div>
        ) : (
          <div className="table-wrap table-fit">
            <table>
              <caption className="sr-only">Odoo inbound sync history</caption>
              <thead>
                <tr>
                  <th>STATUS</th>
                  <th>STARTED</th>
                  <th>FINISHED</th>
                  <th>SEEN</th>
                  <th>CREATED</th>
                  <th>UPDATED</th>
                  <th>DETAILS</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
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
                    <td>
  {run.errorSummary ? (
    <details>
      <summary
        style={{
          cursor: "pointer",
          color: "#0b3a5b",
          fontWeight: 600,
        }}
      >
        View details
      </summary>

      <div
        style={{
          marginTop: 8,
          maxWidth: 360,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          fontSize: 12,
          lineHeight: 1.6,
        }}
      >
        {run.errorSummary}
      </div>
    </details>
  ) : (
    <span style={{ color: "#64748b" }}>—</span>
  )}
</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <OdooSyncPanel
        outbound={outbound}
        canChangeMode={canSync}
        canRetry={canSync}
        note="Outbound delivers visitor additions, updates, check-in, check-out, and card events when Live mode and a write token are configured. Changing mode does not replay historical simulated successes."
      />
    </section>
  );
}
