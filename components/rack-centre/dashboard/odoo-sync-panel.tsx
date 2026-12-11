"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { apiFetch } from "@/lib/api/client";
import { PrototypeBadge } from "@/components/rack-centre/visual";
import type { OutboundSyncSummary } from "@/lib/rack-centre/odoo-outbound.service";

export function OdooSyncPanel({
  outbound,
  note,
}: {
  outbound: OutboundSyncSummary;
  note: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"mode" | "retry" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function setMode(mode: "SIMULATED" | "LIVE") {
    setBusy("mode");
    setMessage(null);
    try {
      await apiFetch("/api/v1/odoo/outbound", {
        method: "PATCH",
        body: JSON.stringify({ mode }),
      });
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The mode could not be changed.");
    } finally {
      setBusy(null);
    }
  }

  async function retry() {
    setBusy("retry");
    setMessage(null);
    try {
      const result = await apiFetch<{ attempted: number; succeeded: number; failed: number }>(
        "/api/v1/odoo/outbound/retry",
        { method: "POST" },
      );
      setMessage(
        result.attempted === 0
          ? "No events are waiting."
          : `Retried ${result.attempted}. ${result.succeeded} succeeded, ${result.failed} failed.`,
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pending events could not be retried.");
    } finally {
      setBusy(null);
    }
  }

  const modeCopy =
    outbound.mode === "LIVE"
      ? "Live mode does not send updates. Odoo only accepts approved-request reads, so each outbound event is recorded as failed."
      : "Outbound updates are recorded here. Odoo has no write API, so this workspace accepts them through the simulated endpoint.";

  const currentMode = outbound.mode === "LIVE" ? "Live" : "Simulated";

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Outbound</h2>
          <p>{note ?? modeCopy}</p>
        </div>
        <div className="sync-actions" role="group" aria-label="Outbound mode">
          <PrototypeBadge>{currentMode}</PrototypeBadge>
          <button
            type="button"
            className={outbound.mode === "SIMULATED" ? "primary-btn is-current" : "outline-btn"}
            aria-pressed={outbound.mode === "SIMULATED"}
            disabled={busy !== null}
            onClick={() => setMode("SIMULATED")}
          >
            Simulated
          </button>
          <button
            type="button"
            className={outbound.mode === "LIVE" ? "primary-btn is-current" : "outline-btn"}
            aria-pressed={outbound.mode === "LIVE"}
            disabled={busy !== null}
            onClick={() => setMode("LIVE")}
          >
            Live
          </button>
          <button type="button" className="outline-btn" disabled={busy !== null} onClick={retry}>
            {busy === "retry" ? "Retrying" : "Retry pending"}
          </button>
        </div>
      </div>

      <div className="sync-counts">
        <div>
          <small>Last outbound</small>
          <strong>{outbound.lastOutboundAt ?? "None yet"}</strong>
        </div>
        <div>
          <small>Outbound events</small>
          <strong>{outbound.total}</strong>
        </div>
        <div>
          <small>Success</small>
          <strong>{outbound.succeeded}</strong>
        </div>
        <div>
          <small>Failed</small>
          <strong>{outbound.failed}</strong>
        </div>
        <div>
          <small>Pending</small>
          <strong>{outbound.pending}</strong>
        </div>
      </div>

      {message ? <p className="notice">{message}</p> : null}

      {outbound.recent.length === 0 ? (
        <div className="rc-empty">
          <strong>No outbound events yet</strong>
          <p>Adding a visitor, checking in, or checking out records one here.</p>
        </div>
      ) : (
        <div className="table-wrap table-fit">
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Reference</th>
                <th>Status</th>
                <th>Mode</th>
                <th>Attempted</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {outbound.recent.map((row) => (
                <tr key={row.id}>
                  <td>{row.eventType}</td>
                  <td>{row.reference ?? ""}</td>
                  <td>
                    <PrototypeBadge>{row.status}</PrototypeBadge>
                  </td>
                  <td>{row.mode}</td>
                  <td>{row.attemptedAt ?? ""}</td>
                  <td>{row.detail ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
