import type { ReactNode } from "react";

import { IntegrationSummary } from "@/components/rack-centre/integrations/integration-frame";
import { IntegrationTabs } from "@/components/rack-centre/integrations/integration-tabs";
import { OdooConnectivityPanel } from "@/components/rack-centre/integrations/odoo-connectivity-panel";
import { getTenantContext } from "@/lib/auth/session";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { formatSyncStatus } from "@/lib/integrations/odoo/odoo-sync-status";
import {
  getOdooConnectivityView,
  type OdooConnectivityView,
} from "@/lib/rack-centre/odoo-connectivity.service";
import {
  EMPTY_OUTBOUND_SUMMARY,
  readOutboundSummary,
  type OutboundSyncSummary,
} from "@/lib/rack-centre/odoo-outbound.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import {
  listOdooSyncRuns,
  type OdooSyncRunSummary,
} from "@/lib/services/odoo-sync.service";
import { hasPermission } from "@/lib/tenant/tenant-context";

import { OdooSyncPanel } from "./odoo-sync-panel";

export async function OdooOperations({
  importControl,
  prepared,
  view = "stacked",
  summary,
}: {
  importControl?: ReactNode;
  view?: "stacked" | "sections";
  summary?: ReactNode;
  /** Skip a second read when the integrations page already loaded this snapshot. */
  prepared?: {
    runs: OdooSyncRunSummary[];
    outbound: OutboundSyncSummary;
    connectivity: OdooConnectivityView | null;
  };
}) {
  const ctx = await getTenantContext();
  if (!ctx) {
    return null;
  }

  const canRead = hasPermission(ctx, PERMISSIONS.INTEGRATION_READ);
  const canSync = hasPermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  if (!canRead && !canSync) {
    return null;
  }

  let runs: OdooSyncRunSummary[] = [];
  let outbound = EMPTY_OUTBOUND_SUMMARY;
  let connectivity: OdooConnectivityView | null = null;

  if (prepared) {
    runs = prepared.runs;
    outbound = prepared.outbound;
    connectivity = prepared.connectivity;
  } else {
    const [runsResult, outboundResult, connectivityResult] = await Promise.allSettled([
      listOdooSyncRuns(ctx),
      readOutboundSummary(ctx.organizationId),
      getOdooConnectivityView(ctx.organizationId),
    ]);
    runs = runsResult.status === "fulfilled" ? runsResult.value.items : [];
    outbound =
      outboundResult.status === "fulfilled" ? outboundResult.value : EMPTY_OUTBOUND_SUMMARY;
    connectivity = connectivityResult.status === "fulfilled" ? connectivityResult.value : null;
  }
  const latest = runs.find((run) => run.finishedAt) ?? runs[0] ?? null;
  const lastImport = latest?.finishedAt ? formatDisplayDateTime(latest.finishedAt) : null;
  const lastSuccessfulInbound =
    connectivity?.lastSuccessfulInboundAt ?? lastImport;
  const inboundHistory = (
    <section className="panel table-panel">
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
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Odoo inbound sync history</caption>
            <thead>
              <tr>
                <th>Status</th>
                <th>Started</th>
                <th>Finished</th>
                <th>Seen</th>
                <th>Created</th>
                <th>Updated</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id}>
                  <td>
                    <span
                      className={`status ${
                        run.status === "SUCCEEDED"
                          ? "success"
                          : run.status === "FAILED" || run.status === "ABANDONED"
                            ? "danger"
                            : run.status === "RUNNING" || run.status === "PARTIAL"
                              ? "warning"
                              : ""
                      }`.trim()}
                    >
                      <i />
                      {formatSyncStatus(run.status)}
                    </span>
                  </td>
                  <td>{formatDisplayDateTime(run.startedAt) ?? "—"}</td>
                  <td>{formatDisplayDateTime(run.finishedAt) ?? "—"}</td>
                  <td>{run.requestsSeen}</td>
                  <td>{run.requestsCreated}</td>
                  <td>{run.requestsUpdated}</td>
                  <td>{run.errorSummary ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  if (view === "sections") {
    return (
      <IntegrationTabs
        label="Odoo"
        tabs={[
          {
            id: "overview",
            label: "Overview",
            panel: summary ?? (
              <IntegrationSummary
                items={[
                  { label: "Connectivity", value: connectivity?.label ?? "Could not be loaded" },
                  { label: "Inbound", value: lastSuccessfulInbound ?? "No successful sync" },
                  { label: "Outbound mode", value: outbound.mode === "LIVE" ? "Live" : "Simulated" },
                  { label: "Last activity", value: outbound.lastOutboundAt ?? lastSuccessfulInbound ?? "No activity" },
                ]}
              />
            ),
          },
          { id: "inbound", label: "Inbound Sync", panel: inboundHistory },
          {
            id: "outbound",
            label: "Outbound Events",
            panel: (
              <OdooSyncPanel
                outbound={outbound}
                canRetry={canSync}
                variant="events"
                note="Retry sends waiting events again. It does not replay historical simulated successes."
              />
            ),
          },
          {
            id: "settings",
            label: "Settings",
            panel: (
              <>
                <OdooSyncPanel
                  outbound={outbound}
                  canChangeMode={canSync}
                  variant="settings"
                  note="Live mode delivers new events to Odoo. Simulated mode keeps them in Entriss. Changing mode does not rewrite history."
                />
                {connectivity ? (
                  <OdooConnectivityPanel
                    status={{ ...connectivity, lastSuccessfulInboundAt: lastSuccessfulInbound }}
                    canProbe={canSync}
                  />
                ) : (
                  <p className="notice alert" role="status">
                    Connectivity status could not be loaded.
                  </p>
                )}
              </>
            ),
          },
        ]}
      />
    );
  }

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

      {inboundHistory}

      <OdooSyncPanel
        outbound={outbound}
        canChangeMode={canSync}
        canRetry={canSync}
        note="Outbound delivers visitor additions, updates, check-in, check-out, and card events when Live mode and a write token are configured. Changing mode does not replay historical simulated successes."
      />
    </section>
  );
}
