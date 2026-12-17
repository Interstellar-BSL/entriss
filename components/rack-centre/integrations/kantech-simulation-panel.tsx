"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { IntegrationRecordTable } from "@/components/rack-centre/integrations/integration-frame";
import { ReceptionCardAssign } from "@/components/rack-centre/reception/reception-card-assign";
import { RackCentreStatusBadge } from "@/components/rack-centre/status-badge";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import {
  simulateKantechProvisioning,
  simulateKantechRevocation,
} from "@/lib/rack-centre/kantech-simulation-action";
import type { KantechDesk } from "@/lib/rack-centre/kantech-simulation.service";

function stateTone(state: KantechDesk["visits"][number]["state"]) {
  if (state === "ready") return "info" as const;
  if (state === "simulated_active" || state === "simulated_revoked") return "warning" as const;
  if (state === "expired" || state === "blocked") return "danger" as const;
  return "neutral" as const;
}

export function KantechSimulationPanel({
  desk,
  canSync,
}: {
  desk: KantechDesk;
  canSync: boolean;
}) {
  const router = useRouter();
  const initialId =
    desk.visits.find((visit) => visit.canAssignCard)?.visitId ??
    desk.visits.find((visit) => visit.state === "ready")?.visitId ??
    desk.visits.find((visit) => visit.canRevoke)?.visitId ??
    desk.visits[0]?.visitId ??
    "";
  const [visitId, setVisitId] = useState(initialId);
  const [pending, setPending] = useState<"provision" | "revoke" | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = useMemo(
    () => desk.visits.find((visit) => visit.visitId === visitId) ?? null,
    [desk.visits, visitId],
  );

  async function provision() {
    if (!selected || pending) {
      return;
    }
    setPending("provision");
    setNotice(null);
    setConfirmRevoke(false);
    try {
      const result = await simulateKantechProvisioning(selected.visitId);
      setNotice(result.message);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  async function revoke() {
    if (!selected || pending) {
      return;
    }
    setPending("revoke");
    setNotice(null);
    try {
      const result = await simulateKantechRevocation(selected.visitId);
      setNotice(result.message);
      setConfirmRevoke(false);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="kantech-page">
      <section className="panel kantech-desk">
        <div className="panel-header">
          <div>
            <h2>Access provisioning</h2>
            <p>Select the checked-in visitor, confirm the assigned card, then simulate the Kantech authorization.</p>
          </div>
        </div>
        {desk.visits.length === 0 ? (
          <div className="rc-empty">
            <strong>No linked visits</strong>
            <p>Approved Odoo visits will appear here after they exist in this workspace.</p>
          </div>
        ) : (
          <>
            <label className="kantech-field">
              Visit
              <select
                className="kantech-select"
                value={selected?.visitId ?? ""}
                onChange={(event) => {
                  setVisitId(event.target.value);
                  setNotice(null);
                  setConfirmRevoke(false);
                }}
              >
                {desk.visits.map((visit) => (
                  <option key={visit.visitId} value={visit.visitId}>
                    {visit.visitorName} · {visit.reference}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <>
                <div className="kantech-info">
                  <div>
                    <span>Visitor</span>
                    <strong>{selected.visitorName}</strong>
                  </div>
                  <div>
                    <span>Access-request reference</span>
                    <strong>{selected.reference}</strong>
                  </div>
                  <div>
                    <span>Check-in</span>
                    <strong>{selected.checkIn}</strong>
                  </div>
                  <div>
                    <span>Check-out</span>
                    <strong>{selected.checkOut}</strong>
                  </div>
                  <div>
                    <span>Assigned card</span>
                    <strong>{selected.cardNumber ?? "Not assigned"}</strong>
                  </div>
                  <div>
                    <span>Simulation status</span>
                    <strong>
                      <RackCentreStatusBadge label={selected.stateLabel} tone={stateTone(selected.state)} />
                    </strong>
                  </div>
                </div>

                <div className="kantech-access">
                  <h3>Approved access</h3>
                  <span>Approved areas</span>
                  {selected.areas.length > 0 ? (
                    <ul className="kantech-areas">
                      {selected.areas.map((area) => (
                        <li key={area}>{area}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>Not recorded</p>
                  )}
                  <div className="kantech-info">
                    <div>
                      <span>Access start</span>
                      <strong>{selected.windowStartLabel}</strong>
                    </div>
                    <div>
                      <span>Access end</span>
                      <strong>{selected.windowEndLabel}</strong>
                    </div>
                  </div>
                </div>

                <div className={`notice kantech-callout ${selected.calloutTone}`} role="status">
                  <strong>{selected.calloutTitle}</strong>
                  <p>{selected.detail}</p>
                </div>

                {selected.canAssignCard ? (
                  <ReceptionCardAssign
                    visitId={selected.visitId}
                    visitorName={selected.visitorName}
                    onAssigned={(message) => {
                      setNotice(message);
                      router.refresh();
                    }}
                  />
                ) : null}

                <div className="kantech-actions">
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void provision()}
                    disabled={!canSync || !selected.canProvision || pending !== null}
                  >
                    {pending === "provision" ? "Simulating…" : "Simulate provisioning"}
                  </button>
                  <Link className="btn" href={selected.receptionHref}>
                    Open Reception
                  </Link>
                  <Link className="btn" href={selected.visitHref}>
                    Open visit
                  </Link>
                </div>
              </>
            ) : null}
          </>
        )}
      </section>

      <section className="panel kantech-desk">
        <div className="panel-header">
          <div>
            <h2>Access revocation</h2>
            <p>Available after an authorized checkout. The visit record and the physical card are not changed.</p>
          </div>
        </div>
        {selected ? (
          <>
            <div className="kantech-info">
              <div>
                <span>Simulated authorization</span>
                <strong>{selected.stateLabel}</strong>
              </div>
              <div>
                <span>Checkout</span>
                <strong>{selected.checkOut}</strong>
              </div>
              <div>
                <span>Assigned card</span>
                <strong>{selected.cardNumber ?? "Not assigned"}</strong>
              </div>
              <div>
                <span>Revocation eligibility</span>
                <strong>{selected.canRevoke ? "Eligible" : "Not eligible"}</strong>
              </div>
            </div>
            {confirmRevoke ? (
              <div className="notice kantech-callout waiting" role="dialog" aria-label="Confirm simulated revocation">
                <strong>Confirm simulated revocation</strong>
                <p>
                  This records a simulated revocation for {selected.visitorName}. No physical Kantech permissions are
                  changed, and the visit stays checked out.
                </p>
              </div>
            ) : null}
            <div className="kantech-actions">
              {confirmRevoke ? (
                <>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void revoke()}
                    disabled={pending !== null}
                  >
                    {pending === "revoke" ? "Recording…" : "Confirm revocation"}
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirmRevoke(false)} disabled={pending !== null}>
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => setConfirmRevoke(true)}
                  disabled={!canSync || !selected.canRevoke || pending !== null}
                >
                  Simulate revocation
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="rc-empty">
            <strong>No visit selected</strong>
            <p>Select a visit before reviewing revocation.</p>
          </div>
        )}
      </section>

      {notice ? (
        <p className="notice kantech-callout waiting" role="status">
          {notice}
        </p>
      ) : null}
      {!canSync ? (
        <p className="notice kantech-callout waiting" role="status">
          You can review this simulation. Running it requires integration sync permission.
        </p>
      ) : null}

      <IntegrationRecordTable
        title="Activity history"
        description="Stored simulation records for this workspace. These are not Kantech acknowledgements."
        caption="Kantech simulation activity"
        columns={["Timestamp", "Visitor", "Request reference", "Operation", "Status", "Correlation ID"]}
        emptyTitle="No simulation activity"
        emptyBody="Fabricated provisioning records are not shown."
        rows={desk.activity.map((row) => ({
          id: row.id,
          cells: [
            formatDisplayDateTime(row.at) ?? "—",
            row.visitorName,
            row.reference,
            row.operation,
            <RackCentreStatusBadge
              key={`${row.id}-status`}
              label={row.status}
              tone={row.status === "Simulated success" ? "warning" : "danger"}
            />,
            row.correlationId,
          ],
        }))}
      />
    </div>
  );
}
