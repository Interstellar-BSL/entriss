"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";

import { PrototypeBadge } from "@/components/rack-centre/visual";
import { formatAccessDateTime, formatAccessWindow } from "@/components/rack-centre/widgets";
import { formatSyncStatus } from "@/lib/integrations/odoo/odoo-sync-status";
import {
  getAccessRequest,
  issuePreCheckInLink,
  resendPreCheckInInvitation,
  revokePreCheckInLink,
  type InvitationEmailReceipt,
} from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import type { AccessRequestDetail } from "@/lib/services/access-request.service";

function formatWhen(value: string | null) {
  return formatAccessDateTime(value) ?? "—";
}

function invitationLabel(status: string) {
  switch (status) {
    case "pending":
      return "Pending";
    case "sent":
      return "Sent";
    case "delivered":
      return "Delivered";
    case "failed":
      return "Failed";
    default:
      return "Not sent";
  }
}

function invitationResult(email: string | null, receipt: InvitationEmailReceipt) {
  if (receipt.status === "sent" || receipt.status === "delivered") {
    return `Invitation sent to ${email || "the visitor"}.`;
  }
  if (receipt.status === "pending") {
    return "The invitation email is pending.";
  }
  if (receipt.error?.includes("No email provider configured")) {
    return "The visitor was kept, but this server has no Graph or SMTP email provider. Resend after the host is configured.";
  }
  return receipt.error ?? "The invitation email could not be sent.";
}

function preCheckLabel(status: string) {
  if (status === "COMPLETED") {
    return "Completed";
  }
  if (status === "IN_PROGRESS") {
    return "In progress";
  }
  if (status === "EXPIRED") {
    return "Expired";
  }
  if (status === "REVOKED") {
    return "Revoked";
  }
  return "Not started";
}

function visitStatusLabel(status: string | null) {
  switch (status) {
    case "CHECKED_IN":
      return "Checked in";
    case "CHECKED_OUT":
      return "Checked out";
    case "APPROVED":
      return "Approved";
    case "PENDING":
      return "Pending";
    case "REJECTED":
      return "Rejected";
    case "CANCELLED":
      return "Cancelled";
    default:
      return "No visit";
  }
}

function odooCheckInLabel(status: string | null, known: boolean) {
  if (!known) {
    return "Not in snapshot";
  }
  if (status === "checked_in") {
    return "Checked in";
  }
  if (status === "checked_out") {
    return "Checked out";
  }
  return "Not arrived";
}

export function AccessRequestDetailPage() {
  const params = useParams<{ requestId: string }>();
  const requestId = params.requestId;
  const { data: session } = useSession();
  const canRegisterVisitors = (session?.user?.permissions ?? []).includes(
    PERMISSIONS.VISITOR_CREATE,
  );
  const [record, setRecord] = useState<AccessRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "visitors" | "cards" | "activity">(
    "overview",
  );

  const load = useCallback(async () => {
    if (!requestId) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getAccessRequest(requestId);
      setRecord(result.accessRequest);
    } catch (err) {
      setRecord(null);
      setError(
        err instanceof ApiError ? err.message : "Could not load this access request.",
      );
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load]);

  const approvedBy = record
    ? record.approvedBy
      ? record.approvedBy
      : record.approvedAutomatically
        ? "Approved automatically"
        : "—"
    : "—";

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Access request</h1>
          <p>Imported request, visitors, and access cards.</p>
        </div>
      </div>

      {loading ? <p className="empty">Loading access request…</p> : null}
      {!loading && error ? (
        <p className="notice alert" role="alert">
          {error}{" "}
          <button type="button" className="text-action" onClick={() => void load()}>
            Retry
          </button>
        </p>
      ) : null}

      {!loading && record ? (
        <div className="page-stack">
            <section className="panel content-card">
              <Link href="/access-requests" className="back-link">
                <ArrowLeft size={14} aria-hidden /> All requests
              </Link>
              <div className="detail-title rc-detail-head">
                <div>
                  <h2>{record.reference || record.odooId}</h2>
                  <p>{record.companyName || "No organization"}</p>
                </div>
                <PrototypeBadge>{record.sourceStatus || "Imported"}</PrototypeBadge>
              </div>
              {canRegisterVisitors ? (
                <div className="form-actions">
                  <Link href={`/access-requests/batch?request=${record.id}`} className="primary-btn">
                    Add visitor
                  </Link>
                </div>
              ) : null}
              <div className="rc-underline-tabs" role="tablist" aria-label="Request sections">
                {(
                  [
                    ["overview", "Overview"],
                    ["visitors", "Visitors"],
                    ["cards", "Access cards"],
                    ["activity", "Activity"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={detailTab === id}
                    className={detailTab === id ? "is-active" : undefined}
                    onClick={() => setDetailTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {detailTab === "overview" ? (
              <div className="info-list">
                {[
                  ["COMPANY", record.companyName || "—"],
                  ["HOST", record.hostLabel || "—"],
                  ["VISIT DATE", formatAccessWindow(record.windowStart, record.windowEnd) ?? "—"],
                  ["LOCATION", record.locationCode || "—"],
                  [
                    "VISITORS",
                    `${record.originalVisitorCount} / ${record.visitorCount}`,
                  ],
                  ["PURPOSE", record.purpose || "—"],
                  ["REQUESTED BY", record.requestedBy || "—"],
                  ["APPROVED BY", approvedBy],
                ].map(([label, value]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              ) : null}
            </section>

            {detailTab === "visitors" ? (
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>Visitors</h2>
                  <p>People named on this request</p>
                </div>
              </div>
              {linkNotice ? (
                <p className="notice" role="status">
                  {linkNotice}
                </p>
              ) : null}
              {record.visitors.length === 0 ? (
                <p className="empty">This request has no imported visitors.</p>
              ) : (
                <div className="visitor-party">
                  {record.visitors.map((visitor) => (
                    <article key={visitor.id} className="visitor-card">
                      <div className="visitor-card-head">
                        <div>
                          <h3>{visitor.name}</h3>
                          <p>
                            {[visitor.company, visitor.email, visitor.phone]
                              .filter(Boolean)
                              .join(" · ") || "No contact details"}
                          </p>
                          {visitor.addedLocally ? (
                            <span className="source-note">Added in Rack Centre</span>
                          ) : null}
                        </div>
                        <PrototypeBadge>{visitStatusLabel(visitor.visitStatus)}</PrototypeBadge>
                      </div>
                      <dl className="visitor-meta">
                        <div>
                          <dt>Access window</dt>
                          <dd>{formatAccessWindow(visitor.windowStart, visitor.windowEnd) ?? "—"}</dd>
                        </div>
                        <div>
                          <dt>Arrival</dt>
                          <dd>
                            {visitor.arrivalState === "unset"
                              ? "—"
                              : visitor.arrivalState === "allowed"
                                ? "Within window"
                                : visitor.arrivalMessage ?? "Outside window"}
                          </dd>
                        </div>
                        <div>
                          <dt>Pre-check-in</dt>
                          <dd>
                            {visitor.preCheckInStatus === "IN_PROGRESS"
                              ? `${preCheckLabel(visitor.preCheckInStatus)} · ${visitor.preCheckInPercent}%`
                              : preCheckLabel(visitor.preCheckInStatus)}
                          </dd>
                        </div>
                        <div>
                          <dt>Invitation</dt>
                          <dd>
                            {invitationLabel(visitor.invitationEmailStatus)}
                            {visitor.invitationLastSentAt
                              ? ` · ${formatWhen(visitor.invitationLastSentAt)}`
                              : ""}
                          </dd>
                        </div>
                        <div>
                          <dt>Identity</dt>
                          <dd>{visitor.identityStatus}</dd>
                        </div>
                        <div>
                          <dt>QR</dt>
                          <dd>{visitor.qrAvailable ? "Ready" : "Not available"}</dd>
                        </div>
                      </dl>
                      <p className="source-note">
                        Source arrival: {odooCheckInLabel(visitor.checkInStatus, visitor.checkInKnown)}
                      </p>
                      <div className="visitor-actions">
                        {visitor.visitId ? (
                          <Link href={`/visits?visit=${visitor.visitId}`} className="outline-btn">
                            Open visit
                          </Link>
                        ) : null}
                        <Link
                          href={`/visitors?q=${encodeURIComponent(visitor.name)}`}
                          className="outline-btn"
                        >
                          Profile
                        </Link>
                        {canRegisterVisitors ? (
                        <button
                          type="button"
                          className="outline-btn"
                          disabled={linkBusy === visitor.id}
                          onClick={() => {
                            if (!requestId) {
                              return;
                            }
                            const canResend =
                              visitor.preCheckInStatus === "IN_PROGRESS" ||
                              visitor.preCheckInStatus === "COMPLETED";
                            setLinkBusy(visitor.id);
                            setLinkNotice(null);
                            const action = canResend
                              ? resendPreCheckInInvitation(requestId, visitor.id)
                              : issuePreCheckInLink(requestId, visitor.id);
                            void action
                              .then((issued) => {
                                setLinkNotice(invitationResult(visitor.email, issued.email));
                                return load();
                              })
                              .catch((err: unknown) => {
                                setLinkNotice(
                                  err instanceof ApiError
                                    ? err.message
                                    : "The invitation email could not be sent.",
                                );
                              })
                              .finally(() => setLinkBusy(null));
                          }}
                        >
                          {visitor.preCheckInStatus === "IN_PROGRESS" ||
                          visitor.preCheckInStatus === "COMPLETED"
                            ? "Resend invitation"
                            : "Send invitation"}
                        </button>
                        ) : null}
                        {canRegisterVisitors &&
                        (visitor.preCheckInStatus === "IN_PROGRESS" ||
                        visitor.preCheckInStatus === "COMPLETED") ? (
                          <button
                            type="button"
                            className="outline-btn"
                            disabled={linkBusy === visitor.id}
                            onClick={() => {
                              if (!requestId) {
                                return;
                              }
                              setLinkBusy(visitor.id);
                              void revokePreCheckInLink(requestId, visitor.id)
                                .then(() => {
                                  setLinkNotice("This invitation link has been revoked.");
                                  return load();
                                })
                                .catch((err: unknown) => {
                                  setLinkNotice(
                                    err instanceof ApiError
                                      ? err.message
                                      : "Could not revoke the invitation link.",
                                  );
                                })
                                .finally(() => setLinkBusy(null));
                            }}
                          >
                            Revoke
                          </button>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
            ) : null}

            {detailTab === "cards" ? (
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>Access cards</h2>
                  <p>Cards issued for this request</p>
                </div>
              </div>
              {record.cards.length === 0 ? (
                <p className="empty">No card number was issued for this request.</p>
              ) : (
                <div className="table-wrap table-fit">
                  <table>
                    <thead>
                      <tr>
                        <th>CARD NUMBER</th>
                        <th>STATUS</th>
                        <th>VALID FROM</th>
                        <th>VALID UNTIL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {record.cards.map((card) => (
                        <tr key={card.id}>
                          <td>
                            <strong>{card.cardNumber}</strong>
                          </td>
                          <td>
                            <PrototypeBadge>{card.status}</PrototypeBadge>
                          </td>
                          <td>{formatWhen(card.validFrom)}</td>
                          <td>{formatWhen(card.validTo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            ) : null}

          {detailTab === "activity" ? (
          <section className="panel content-card">
            <h2>Import</h2>
            <p>
              Last import for this request. Workspace sync history is in{" "}
              <Link href="/integrations">Integrations</Link>.
            </p>
            <div className="info-list">
              <div>
                <small>STATUS</small>
                <strong>
                  <PrototypeBadge>
                    {formatSyncStatus(record.syncStatus)}
                  </PrototypeBadge>
                </strong>
              </div>
              <div>
                <small>LAST SYNC</small>
                <strong>{formatWhen(record.lastSyncAt)}</strong>
              </div>
              <div>
                <small>IMPORTED</small>
                <strong>{formatWhen(record.createdAt)}</strong>
              </div>
            </div>
            {record.importRuns.length === 0 ? (
              <p className="empty">This request is not linked to a sync run.</p>
            ) : (
              <ul className="import-runs">
                {record.importRuns.map((run) => (
                  <li key={run.id}>
                    <PrototypeBadge>
                      {run.status.charAt(0) + run.status.slice(1).toLowerCase()}
                    </PrototypeBadge>
                    <span>
                      {run.trigger.charAt(0) + run.trigger.slice(1).toLowerCase()} ·{" "}
                      {formatWhen(run.startedAt)}
                      {run.finishedAt ? ` – ${formatWhen(run.finishedAt)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
