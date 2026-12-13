"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useCallback, useState, useEffect } from "react";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { initials } from "@/components/rack-centre/visual";
import { RackCentreStatusBadge } from "@/components/rack-centre/status-badge";
import { VisitBadgeQr } from "@/components/visits/visit-badge-qr";
import { ApiError } from "@/lib/api/client";
import { checkInVisit, checkOutVisit, getRackCentreVisitDetail, type RackCentreVisitDetail } from "@/lib/api/visits";
import { PERMISSIONS } from "@/lib/rbac/permissions";

import "@/components/rack-centre/access-requests/access-requests.css";
import "./visit-detail.css";

const TABS = ["Overview", "Access & Identification", "Timeline"] as const;
type DetailTab = (typeof TABS)[number];

function qrStatusLabel(status: RackCentreVisitDetail["qr"]["status"]) {
  switch (status) {
    case "active":
      return "Active";
    case "expired":
      return "QR expired";
    case "revoked":
      return "QR revoked";
    default:
      return "QR not issued";
  }
}

export function VisitDetailPage({ visitId }: { visitId: string }) {
  const { data: session } = useSession();
  const permissions = session?.user?.permissions ?? [];
  const canCheckIn = permissions.includes(PERMISSIONS.VISIT_CHECK_IN);
  const canCheckOut = permissions.includes(PERMISSIONS.VISIT_CHECK_OUT);
  const [detail, setDetail] = useState<RackCentreVisitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"in" | "out" | null>(null);
  const [tab, setTab] = useState<DetailTab>("Overview");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDetail(await getRackCentreVisitDetail(visitId));
    } catch (err) {
      setDetail(null);
      setError(err instanceof ApiError ? err.message : "Could not load this visit.");
    } finally {
      setLoading(false);
    }
  }, [visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runAction(kind: "in" | "out") {
    setBusy(kind);
    setActionError(null);
    try {
      if (kind === "in") await checkInVisit(visitId);
      else await checkOutVisit(visitId);
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "The visit could not be updated.");
    } finally {
      setBusy(null);
    }
  }

  const name = detail ? `${detail.visitor.firstName} ${detail.visitor.lastName}`.trim() : "";
  const showQr = detail?.qr.status === "active" && Boolean(detail.qr.payload);

  return (
    <div className="visit-detail">
      <Link className="back-link" href="/visits">← Visits</Link>
      <RackCentreScreen
        section="Visitor Operations"
        title="Visits"
        actions={detail ? (
          <>
            <Link className="btn" href={`/visitors/${detail.visitor.id}`}>View profile</Link>
            <Link className="btn" href={`/access-requests/${detail.request.id}`}>View request</Link>
            {showQr ? (
              <button type="button" className="btn" onClick={() => setTab("Access & Identification")}>
                View QR
              </button>
            ) : null}
            {canCheckIn && detail.visit.canCheckIn ? (
              <button type="button" className="btn primary" disabled={busy !== null} onClick={() => void runAction("in")}>
                {busy === "in" ? "Checking in…" : "Check-in"}
              </button>
            ) : null}
            {canCheckOut && detail.visit.canCheckOut ? (
              <button type="button" className="btn" disabled={busy !== null} onClick={() => void runAction("out")}>
                {busy === "out" ? "Checking out…" : "Check-out"}
              </button>
            ) : null}
            {canCheckIn || canCheckOut ? <Link className="btn" href="/reception">Reception</Link> : null}
          </>
        ) : null}
      >
        {loading ? <p className="empty">Loading visit…</p> : null}
        {!loading && error ? (
          <p className="notice alert" role="alert">
            {error} <button type="button" className="text-action" onClick={() => void load()}>Retry</button>
          </p>
        ) : null}
        {actionError ? <p className="notice alert" role="alert">{actionError}</p> : null}
        {detail ? (
          <>
            <div className="tabs" role="tablist" aria-label="Visit detail">
              {TABS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  className={tab === item ? "active" : ""}
                  aria-selected={tab === item}
                  onClick={() => setTab(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            {tab === "Overview" ? (
              <section className="panel journey-panel">
                <div className="panel-head">
                  <div className="person">
                    <span className="avatar">
                      {detail.visitor.photoUrl ? <img src={detail.visitor.photoUrl} alt="" /> : initials(name)}
                    </span>
                    <div>
                      <h2>{name}</h2>
                      <p>{detail.request.reference} · {detail.visitor.company?.trim() || "Company not specified"}</p>
                    </div>
                  </div>
                  <RackCentreStatusBadge status={detail.visit.statusLabel} />
                </div>
                <div className="journey">
                  {detail.steps.map((step, index) => (
                    <div className={`journey-step ${step.state === "complete" ? "complete" : step.state}`} key={step.label}>
                      <span>{step.state === "complete" ? <RackIcon name="check" size={14} /> : index + 1}</span>
                      <div>
                        <strong>{step.label}</strong>
                        <small>{step.detail}</small>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="visit-detail-grid">
                  <div><span>Approved access window</span><strong>{detail.visit.window}</strong></div>
                  <div><span>Current location</span><strong>{detail.visit.location}</strong></div>
                  <div><span>Access card</span><strong>{detail.card}</strong></div>
                  <div><span>Fingerprint status</span><strong>{detail.fingerprint}</strong></div>
                  {detail.biostarAccess ? (
                    <div><span>BioStar access</span><strong>{detail.biostarAccess.label}</strong></div>
                  ) : null}
                </div>
                <div className="info-grid">
                  <div><span>Purpose</span><strong>{detail.visit.purpose}</strong></div>
                  {detail.host ? <div><span>Host</span><strong>{detail.host}</strong></div> : null}
                  {detail.areas.length > 0 ? <div><span>Approved areas</span><strong>{detail.areas.join(" · ")}</strong></div> : null}
                </div>
              </section>
            ) : null}
            {tab === "Access & Identification" ? (
              <div className="access-layout">
                <section className="panel profile-main">
                  <h2>Visitor photo</h2>
                  {detail.visitor.capturedPhotoUrl ? (
                    <img className="captured-photo" src={detail.visitor.capturedPhotoUrl} alt="" />
                  ) : (
                    <p className="empty">No visitor photo captured</p>
                  )}
                </section>
                <section className="panel profile-main">
                  <h2>Visit QR</h2>
                  {showQr && detail.qr.payload ? (
                    <div className="code-frame">
                      <VisitBadgeQr payload={detail.qr.payload} size={168} />
                      <strong>{qrStatusLabel(detail.qr.status)}</strong>
                      {detail.qr.expiresLabel ? <small>Valid until {detail.qr.expiresLabel}</small> : null}
                    </div>
                  ) : (
                    <p className="empty">{qrStatusLabel(detail.qr.status)}</p>
                  )}
                  <h2>Barcode</h2>
                  {detail.barcode ? (
                    <div className="code-frame">
                      <strong>{detail.barcode}</strong>
                      <small>Badge identifier</small>
                    </div>
                  ) : (
                    <p className="empty">Barcode not available</p>
                  )}
                </section>
                <section className="panel profile-main">
                  <h2>Identification</h2>
                  <div className="info-grid">
                    <div><span>Document</span><strong>{detail.document}</strong></div>
                  </div>
                  <h2>Access credentials</h2>
                  <div className="info-grid">
                    <div><span>Access card</span><strong>{detail.accessCard?.number ?? "Not assigned"}</strong></div>
                    <div><span>Card status</span><strong>{detail.accessCard?.status ?? "Not assigned"}</strong></div>
                    {detail.accessCard?.validity ? <div><span>Validity</span><strong>{detail.accessCard.validity}</strong></div> : null}
                    <div><span>Fingerprint</span><strong>{detail.fingerprint}</strong></div>
                    {detail.biostarAccess ? (
                      <div><span>BioStar access</span><strong>{detail.biostarAccess.label}</strong></div>
                    ) : null}
                  </div>
                </section>
              </div>
            ) : null}
            {tab === "Timeline" ? (
              <section className="panel profile-main">
                <h2>Timeline</h2>
                {detail.timeline.length === 0 ? <p className="empty">No activity is recorded for this visit.</p> : detail.timeline.map((event) => (
                  <div className="event-line" key={event.id}>
                    <span><RackIcon name="history" size={16} /></span>
                    <div>
                      <strong>{event.label}</strong>
                      <small>{event.actor} · {event.atLabel} · {event.outcome}</small>
                    </div>
                  </div>
                ))}
              </section>
            ) : null}
          </>
        ) : null}
      </RackCentreScreen>
    </div>
  );
}
