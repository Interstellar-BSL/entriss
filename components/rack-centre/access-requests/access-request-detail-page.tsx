"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useId, useState } from "react";

import {
  InvitationDialogs,
  invitationActionLabel,
  type InvitationDialog,
} from "@/components/rack-centre/access-requests/invitation-manager";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { initials } from "@/components/rack-centre/visual";
import { listAuditLog, type AuditLogEntryView } from "@/lib/api/audit-log";
import { getAccessRequest } from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";
import { invitationMenuActions, needsContactEmail } from "@/lib/rack-centre/invitation-actions";
import { formatDetailSubtitle, formatLagosStamp, formatRequestWindow, requestWindowStatus } from "@/lib/rack-centre/request-window-status";
import {
  checkInCompliance,
  hseBadge,
  identityCompliance,
  invitationCompliance,
  preCheckCompliance,
  type ComplianceBadge,
} from "@/lib/rack-centre/visitor-compliance";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import type { AccessRequestDetail, AccessRequestVisitorSummary } from "@/lib/services/access-request.service";

import "./access-request-detail.css";

const TABS = [
  ["overview", "Overview"],
  ["visitors", "Visitors"],
  ["cards", "Access Cards"],
  ["activity", "Activity"],
] as const;

type DetailTab = (typeof TABS)[number][0];

function Badge({ badge }: { badge: ComplianceBadge }) {
  return (
    <span className={`status ${badge.tone}`.trim()}>
      <i />
      {badge.label}
    </span>
  );
}

function requestTitle(record: AccessRequestDetail) {
  const description = record.description?.trim();
  if (description) {
    return description;
  }
  const purpose = record.purpose?.trim();
  if (purpose) {
    return purpose;
  }
  const company = record.companyName?.trim();
  if (company) {
    return company;
  }
  return "Access request";
}

function approvalLabel(record: AccessRequestDetail) {
  const source = record.sourceStatus?.trim();
  if (!source) {
    return "Not recorded";
  }
  const label = source.charAt(0).toUpperCase() + source.slice(1);
  if (record.approvedBy) {
    return `${label} · ${record.approvedBy}`;
  }
  if (record.approvedAutomatically) {
    return `${label} · Approved automatically`;
  }
  return label;
}

function cardStatus(status: string): ComplianceBadge {
  const label = status.trim() || "Not recorded";
  const normalized = label.toLowerCase();
  if (normalized === "issued") {
    return { label: "Issued", tone: "success" };
  }
  if (normalized === "returned") {
    return { label: "Returned", tone: "" };
  }
  if (normalized === "none") {
    return { label: "None", tone: "" };
  }
  return { label: label.charAt(0).toUpperCase() + label.slice(1), tone: "" };
}

export function AccessRequestDetailPage() {
  const params = useParams<{ requestId: string }>();
  const requestId = params.requestId;
  const router = useRouter();
  const tabListId = useId();
  const { data: session } = useSession();
  const canRegisterVisitors = (session?.user?.permissions ?? []).includes(PERMISSIONS.VISITOR_CREATE);
  const [record, setRecord] = useState<AccessRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<InvitationDialog | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [menuBox, setMenuBox] = useState<{ top: number; left: number } | null>(null);
  const [tab, setTab] = useState<DetailTab>("visitors");
  const [activity, setActivity] = useState<AuditLogEntryView[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);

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
      setError(err instanceof ApiError ? err.message : "Could not load this access request.");
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (tab !== "activity" || !record?.reference) {
      return;
    }
    let cancelled = false;
    setActivityLoading(true);
    setActivityError(null);
    void listAuditLog({ request: record.reference, page: 1 })
      .then((page) => {
        if (!cancelled) {
          setActivity(page.items);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setActivity([]);
          setActivityError(err instanceof ApiError ? err.message : "Could not load activity.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setActivityLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, record]);

  useEffect(() => {
    if (!menuFor) {
      return;
    }
    function close(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("[data-row-menu]")) {
        setMenuFor(null);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuFor(null);
      }
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuFor]);

  function openHeaderInvitations() {
    if (!record) {
      return;
    }
    const missing = record.visitors.filter(needsContactEmail);
    setMenuFor(null);
    if (missing.length > 0) {
      setDialog({ type: "contact", visitorIds: missing.map((visitor) => visitor.id), followUp: "send" });
      return;
    }
    setDialog({ type: "send", selectedIds: "eligible" });
  }

  function openVisitorAction(visitor: AccessRequestVisitorSummary, action: ReturnType<typeof invitationMenuActions>[number]) {
    setMenuFor(null);
    if (action === "send") {
      if (!visitor.email?.trim()) {
        setDialog({ type: "contact", visitorIds: [visitor.id], followUp: "send" });
        return;
      }
      setDialog({ type: "send", selectedIds: [visitor.id] });
      return;
    }
    if (action === "resend") {
      setDialog({ type: "resend", visitorId: visitor.id });
      return;
    }
    if (action === "send-new") {
      if (!visitor.email?.trim()) {
        setDialog({ type: "contact", visitorIds: [visitor.id], followUp: "send-new" });
        return;
      }
      setDialog({ type: "send-new", visitorId: visitor.id });
      return;
    }
    setDialog({ type: "revoke", visitorId: visitor.id });
  }

  const status = record ? requestWindowStatus(record) : null;
  const canAddVisitor =
    canRegisterVisitors &&
    Boolean(status) &&
    status!.label !== "Expired" &&
    status!.label !== "Cancelled" &&
    status!.label !== "Archived";
  const visitorNames = new Map(record?.visitors.map((visitor) => [visitor.visitorId, visitor.name]) ?? []);

  return (
    <div className="request-detail">
      {loading ? <p className="empty">Loading access request…</p> : null}
      {!loading && error ? (
        <p className="notice alert" role="alert">
          {error}{" "}
          <button type="button" className="text-action" onClick={() => void load()}>
            Retry
          </button>
        </p>
      ) : null}
      {!loading && record && status ? (
        <>
          <Link href="/access-requests" className="back-link">
            ← Access Requests
          </Link>
          <div className="detail-title">
            <div>
              <div className="eyebrow">{record.reference?.trim() || record.odooId}</div>
              <h1>{requestTitle(record)}</h1>
              <p>{formatDetailSubtitle(record.locationCode, record.windowStart, record.windowEnd)}</p>
            </div>
            <div>
              <button
                type="button"
                className="btn"
                disabled={!canRegisterVisitors}
                title={canRegisterVisitors ? undefined : "You do not have permission to send invitations."}
                onClick={openHeaderInvitations}
              >
                <RackIcon name="mail" />
                Send invitation
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={!canAddVisitor}
                title={
                  canAddVisitor
                    ? undefined
                    : !canRegisterVisitors
                      ? "You do not have permission to add visitors."
                      : "Visitors can only be added to an approved request inside its access window."
                }
                onClick={() => router.push(`/access-requests/batch?request=${record.id}`)}
              >
                <RackIcon name="plus" />
                Add visitor
              </button>
            </div>
          </div>
          <div className="detail-summary">
            <div>
              <span>Request status</span>
              <Badge badge={status} />
            </div>
            <div>
              <span>Approved visitors</span>
              <strong>
                {record.originalVisitorCount} approved / {record.visitorCount} registered
              </strong>
            </div>
            <div>
              <span>Host</span>
              <strong>{record.hostLabel?.trim() || "Host not specified"}</strong>
            </div>
            <div>
              <span>Access zone</span>
              <strong>
                {record.areasAccessed.length > 0
                  ? record.areasAccessed.join(" · ")
                  : "Access zone not specified"}
              </strong>
            </div>
          </div>
          <div className="tabs" role="tablist" aria-label="Request sections" id={tabListId}>
            {TABS.map(([id, label], index) => (
              <button
                key={id}
                id={`${tabListId}-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls={`${tabListId}-${id}-panel`}
                tabIndex={tab === id ? 0 : -1}
                className={tab === id ? "active" : undefined}
                onClick={() => setTab(id)}
                onKeyDown={(event) => {
                  const move =
                    event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : null;
                  if (move === null && event.key !== "Home" && event.key !== "End") {
                    return;
                  }
                  event.preventDefault();
                  const next =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? TABS.length - 1
                        : (index + (move ?? 0) + TABS.length) % TABS.length;
                  const nextId = TABS[next][0];
                  setTab(nextId);
                  document.getElementById(`${tabListId}-${nextId}`)?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "overview" ? (
            <section
              className="panel profile-main"
              role="tabpanel"
              id={`${tabListId}-overview-panel`}
              aria-labelledby={`${tabListId}-overview`}
            >
              <h2>Request</h2>
              <div className="info-grid">
                <div>
                  <span>Request reference</span>
                  <strong>{record.reference?.trim() || record.odooId}</strong>
                </div>
                <div>
                  <span>Description</span>
                  <strong>{record.description?.trim() || "Description not specified"}</strong>
                </div>
                <div>
                  <span>Company</span>
                  <strong>{record.companyName?.trim() || "Company not specified"}</strong>
                </div>
                <div>
                  <span>Host</span>
                  <strong>{record.hostLabel?.trim() || "Host not specified"}</strong>
                </div>
                <div>
                  <span>Approved window</span>
                  <strong>{formatRequestWindow(record.windowStart, record.windowEnd)}</strong>
                </div>
                <div>
                  <span>Areas accessed</span>
                  <strong>
                    {record.areasAccessed.length > 0
                      ? record.areasAccessed.join(" · ")
                      : "Access zone not specified"}
                  </strong>
                </div>
                <div>
                  <span>Purpose of access</span>
                  <strong>{record.purpose?.trim() || "Purpose not specified"}</strong>
                </div>
                <div>
                  <span>Request approval status</span>
                  <strong>{approvalLabel(record)}</strong>
                </div>
                <div>
                  <span>Visitors</span>
                  <strong>
                    {record.originalVisitorCount} approved / {record.visitorCount} registered
                  </strong>
                </div>
              </div>
            </section>
          ) : null}
          {tab === "visitors" ? (
            <section
              className="panel table-panel"
              role="tabpanel"
              id={`${tabListId}-visitors-panel`}
              aria-labelledby={`${tabListId}-visitors`}
            >
              <div className="panel-head pad">
                <div>
                  <h2>Registered visitors</h2>
                  <p>Compliance and arrival status for this request</p>
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={!canAddVisitor}
                  title={
                    canAddVisitor
                      ? undefined
                      : !canRegisterVisitors
                        ? "You do not have permission to add visitors."
                        : "Visitors can only be added to an approved request inside its access window."
                  }
                  onClick={() => router.push(`/access-requests/batch?request=${record.id}`)}
                >
                  <RackIcon name="plus" />
                  Add visitor
                </button>
              </div>
              {record.visitors.length === 0 ? (
                <p className="empty">This request has no visitors.</p>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Visitor</th>
                        <th>Pre-check-in</th>
                        <th>Identity</th>
                        <th>HSE</th>
                        <th>Check-in</th>
                        <th>Invitation</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {record.visitors.map((visitor) => (

                          <tr
                            key={visitor.id}
                            tabIndex={0}
                            onClick={() =>
                              router.push(`/visitors/${visitor.visitorId}`)
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                router.push(`/visitors/${visitor.visitorId}`);
                              }
                            }}
                          >
                            <td>
                              <div className="person">
                                <span className="avatar sm">
                                  {visitor.photoUrl ? (
                                    <img src={visitor.photoUrl} alt="" />
                                  ) : (
                                    initials(visitor.name)
                                  )}
                                </span>
                                <div>
                                  <strong>{visitor.name}</strong>
                                  <small>{visitor.company?.trim() || "Company not specified"}</small>
                                </div>
                              </div>
                            </td>
                            <td>
                              <Badge badge={preCheckCompliance(visitor.preCheckInStatus)} />
                            </td>
                            <td>
                              <Badge badge={identityCompliance(visitor.identityStatus)} />
                            </td>
                            <td>
                              <Badge badge={hseBadge(visitor.hseStatus)} />
                            </td>
                            <td>
                              <Badge
                                badge={checkInCompliance({
                                  visitStatus: visitor.visitStatus,
                                  checkInStatus: visitor.checkInStatus,
                                })}
                              />
                            </td>
                            <td>
                              <Badge
                                badge={invitationCompliance({
                                  invitationEmailStatus: visitor.invitationEmailStatus,
                                  preCheckInStatus: visitor.preCheckInStatus,
                                })}
                              />
                            </td>
                            <td data-row-menu="" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                              {visitor.visitId ? (
                                <button
                                  type="button"
                                  className="text-action"
                                  onClick={() => router.push(`/visits/${visitor.visitId}`)}
                                >
                                  Visit
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="more"
                                aria-label={`Actions for ${visitor.name}`}
                                aria-haspopup="menu"
                                aria-expanded={menuFor === visitor.id}
                                onClick={(event) => {
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  setMenuBox({ top: rect.bottom + 4, left: Math.max(8, rect.right - 196) });
                                  setMenuFor((current) => (current === visitor.id ? null : visitor.id));
                                }}
                              >
                                •••
                              </button>
                            </td>
                          </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
          {tab === "cards" ? (
            <section
              className="panel table-panel"
              role="tabpanel"
              id={`${tabListId}-cards-panel`}
              aria-labelledby={`${tabListId}-cards`}
            >
              <div className="panel-head pad">
                <div>
                  <h2>Access cards</h2>
                  <p>Cards recorded for this request</p>
                </div>
              </div>
              {record.cards.length === 0 ? (
                <p className="empty">No access card is assigned to this request.</p>
              ) : (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Visitor</th>
                        <th>Card number</th>
                        <th>Card status</th>
                        <th>Valid from</th>
                        <th>Valid until</th>
                      </tr>
                    </thead>
                    <tbody>
                      {record.cards.map((card) => (
                        <tr key={card.id}>
                          <td>{visitorNames.get(card.visitorId) || "Visitor not specified"}</td>
                          <td>{card.cardNumber}</td>
                          <td>
                            <Badge badge={cardStatus(card.status)} />
                          </td>
                          <td>{formatLagosStamp(card.validFrom)}</td>
                          <td>{formatLagosStamp(card.validTo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
          {tab === "activity" ? (
            <section
              className="panel profile-main"
              role="tabpanel"
              id={`${tabListId}-activity-panel`}
              aria-labelledby={`${tabListId}-activity`}
            >
              <h2>Activity</h2>
              {activityLoading ? <p className="empty">Loading activity…</p> : null}
              {activityError ? (
                <p className="notice alert" role="alert">
                  {activityError}
                </p>
              ) : null}
              {!activityLoading && !activityError && activity.length === 0 && record.importRuns.length === 0 ? (
                <p className="empty">No activity has been recorded for this request.</p>
              ) : null}
              <div className="activity-list">
                {record.importRuns.map((run) => (
                  <div className="activity" key={run.id}>
                    <span className="avatar sm">OD</span>
                    <div>
                      <strong>Request synchronized</strong>
                      <span>
                        Odoo · {run.trigger.charAt(0).toUpperCase() + run.trigger.slice(1).toLowerCase()} ·{" "}
                        {run.status.charAt(0).toUpperCase() + run.status.slice(1).toLowerCase()}
                      </span>
                    </div>
                    <time>{formatLagosStamp(run.finishedAt ?? run.startedAt)}</time>
                  </div>
                ))}
                {activity.map((entry) => (
                  <div className="activity" key={entry.id}>
                    <span className="avatar sm">{initials(entry.actorName || entry.eventLabel)}</span>
                    <div>
                      <strong>{entry.eventLabel}</strong>
                      <span>
                        {entry.actorName}
                        {entry.visitorName ? ` · ${entry.visitorName}` : ""} · {entry.status}
                      </span>
                    </div>
                    <time>{formatLagosStamp(entry.occurredAt)}</time>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          {menuFor && menuBox ? (
            <div className="row-menu" data-row-menu="" role="menu" style={{ top: menuBox.top, left: menuBox.left }}>
              {(() => {
                const visitor = record.visitors.find((item) => item.id === menuFor);
                if (!visitor) {
                  return null;
                }
                const actions = canRegisterVisitors ? invitationMenuActions(visitor) : [];
                if (actions.length === 0) {
                  return (
                    <p>
                      {canRegisterVisitors
                        ? "No invitation can be sent for this visit."
                        : "You do not have permission to manage invitations."}
                    </p>
                  );
                }
                return actions.map((action) => (
                  <button
                    key={action}
                    type="button"
                    role="menuitem"
                    className={action === "revoke" ? "danger" : undefined}
                    onClick={() => openVisitorAction(visitor, action)}
                  >
                    {invitationActionLabel(action)}
                  </button>
                ));
              })()}
            </div>
          ) : null}
          {dialog && requestId ? (
            <InvitationDialogs
              requestId={requestId}
              visitors={record.visitors}
              dialog={dialog}
              onClose={() => setDialog(null)}
              onReload={load}
              onContactsSaved={(followUp, visitorId) => {
                if (followUp === "send-new" && visitorId) {
                  setDialog({ type: "send-new", visitorId });
                  return;
                }
                setDialog(followUp === "send" ? { type: "send", selectedIds: "eligible" } : null);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
