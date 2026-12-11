"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { apiFetch } from "@/lib/api/client";
import type { OutboundSyncSummary } from "@/lib/rack-centre/odoo-outbound.service";

export function OdooSyncPanel({
  outbound,
  lastInbound,
  note,
}: {
  outbound: OutboundSyncSummary;
  lastInbound: string;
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

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Odoo synchronisation</h2>
          <p>{note ?? modeCopy}</p>
        </div>
        <div className="sync-actions">
          <button
            type="button"
            className={outbound.mode === "SIMULATED" ? "primary-btn" : "outline-btn"}
            disabled={busy !== null}
            onClick={() => setMode("SIMULATED")}
          >
            Simulated
          </button>
          <button
            type="button"
            className={outbound.mode === "LIVE" ? "primary-btn" : "outline-btn"}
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
          <small>Last sync</small>
          <strong>{outbound.lastOutboundAt ?? lastInbound}</strong>
          <span>
            {outbound.lastOutboundAt
              ? `Outbound ${outbound.lastOutboundAt}`
              : "No outbound event yet"}
            {lastInbound ? ` · Inbound ${lastInbound}` : ""}
          </span>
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

      <div className="table-wrap">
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
            {outbound.recent.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  No outbound events yet. Adding a visitor, checking in, or checking out records one.
                </td>
              </tr>
            ) : (
              outbound.recent.map((row) => (
                <tr key={row.id}>
                  <td>{row.eventType}</td>
                  <td>{row.reference ?? "—"}</td>
                  <td>{row.status}</td>
                  <td>{row.mode}</td>
                  <td>{row.attemptedAt ?? "—"}</td>
                  <td>{row.detail ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
