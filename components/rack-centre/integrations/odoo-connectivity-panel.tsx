"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { PrototypeBadge } from "@/components/rack-centre/visual";
import {
  probeOdooConnectivityStatus,
  type OdooConnectivityView,
} from "@/lib/api/odoo-connectivity";

export function OdooConnectivityPanel({
  status,
  canProbe,
}: {
  status: OdooConnectivityView;
  canProbe: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [current, setCurrent] = useState(status);

  async function probe() {
    setBusy(true);
    setMessage(null);
    try {
      const next = await probeOdooConnectivityStatus();
      setCurrent(next);
      setMessage(
        next.state === "ONLINE"
          ? "Odoo is reachable. Background recovery can resume queued events."
          : next.lastConnectivityError ?? "Odoo is still unreachable.",
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Connectivity probe failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Connectivity</h2>
          <p>
            Distinguishes Odoo availability from Entriss and kiosk offline states. Cached
            approved data is never labelled as freshly synchronized.
          </p>
        </div>
        <div className="sync-actions">
          <PrototypeBadge>{current.stateLabel}</PrototypeBadge>
          {canProbe ? (
            <button type="button" className="outline-btn" disabled={busy} onClick={probe}>
              {busy ? "Testing" : "Test Odoo connection"}
            </button>
          ) : null}
        </div>
      </div>

      {current.bannerMessage ? (
        <p className="notice alert" role="status">
          {current.bannerMessage}
        </p>
      ) : null}

      <div className="sync-counts">
        <div>
          <small>Indicator</small>
          <strong>{current.label}</strong>
        </div>
        <div>
          <small>Last reachable</small>
          <strong>{current.lastReachableAt ?? "Never"}</strong>
        </div>
        <div>
          <small>Last probe</small>
          <strong>{current.lastProbeAt ?? "Never"}</strong>
        </div>
        <div>
          <small>Last successful inbound</small>
          <strong>{current.lastSuccessfulInboundAt ?? "None yet"}</strong>
        </div>
        <div>
          <small>Pending outbound</small>
          <strong>{current.pendingOutbound}</strong>
        </div>
        <div>
          <small>Last recovery</small>
          <strong>
            {current.lastRecoveryStatus
              ? `${current.lastRecoveryStatus}${current.lastRecoveryAt ? ` · ${current.lastRecoveryAt}` : ""}`
              : "None yet"}
          </strong>
        </div>
      </div>

      <p className="muted-copy">{current.detail}</p>
      {current.lastConnectivityError ? (
        <p className="notice">
          Last probe error: {current.lastConnectivityError}
        </p>
      ) : null}
      {message ? <p className="notice">{message}</p> : null}

      <div className="connectivity-legend">
        <p>
          <strong>Odoo unavailable</strong> — Entriss continues with last synchronized
          approvals. Check-in and checkout stay on Entriss records.
        </p>
        <p>
          <strong>Entriss server unavailable</strong> — kiosk/reception cannot safely
          validate QR or enforce identity/HSE; do not grant access offline.
        </p>
        <p>
          <strong>Kiosk offline</strong> — local browser has no path to Entriss; full
          offline check-in is not enabled on this deployment.
        </p>
      </div>
    </section>
  );
}
