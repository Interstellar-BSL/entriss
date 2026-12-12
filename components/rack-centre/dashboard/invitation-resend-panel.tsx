"use client";

import { useState } from "react";

import { PrototypeBadge } from "@/components/rack-centre/visual";
import { formatAccessDateTime } from "@/components/rack-centre/widgets";
import { resendPreCheckInInvitation } from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";

type InvitationRow = {
  preCheckInId: string;
  requestId: string;
  requestVisitorId: string;
  visitorName: string;
  reference: string;
  email: string | null;
  status: "pending" | "sent" | "delivered" | "failed" | "not_sent";
  lastSentAt: string | null;
  lastError: string | null;
};

function invitationLabel(status: InvitationRow["status"]) {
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

export function InvitationResendPanel({
  invitations,
  note,
}: {
  invitations: InvitationRow[];
  note: string | null;
}) {
  const [rows, setRows] = useState(invitations);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(note);

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Invitations</h2>
          <p>Visitors with a pre-check-in invitation. Resend emails a new link.</p>
        </div>
      </div>
      {notice ? <p className="notice" role="status">{notice}</p> : null}
      {rows.length === 0 ? (
        <p className="empty">No invitations have been issued.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>VISITOR</th>
                <th>REQUEST</th>
                <th>EMAIL</th>
                <th>STATUS</th>
                <th>LAST SENT</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.preCheckInId}>
                  <td>
                    <strong>{row.visitorName}</strong>
                  </td>
                  <td>{row.reference}</td>
                  <td>{row.email || "—"}</td>
                  <td>
                    <PrototypeBadge>{invitationLabel(row.status)}</PrototypeBadge>
                    {row.status === "failed" && row.lastError ? (
                      <span className="source-note">{row.lastError}</span>
                    ) : null}
                  </td>
                  <td>{formatAccessDateTime(row.lastSentAt) ?? "—"}</td>
                  <td>
                    <button
                      type="button"
                      className="outline-btn"
                      disabled={busy === row.preCheckInId}
                      onClick={() => {
                        setBusy(row.preCheckInId);
                        setNotice(null);
                        void resendPreCheckInInvitation(row.requestId, row.requestVisitorId, {
                          acknowledgeReplacement: true,
                        })
                          .then((result) => {
                            setRows((current) =>
                              current.map((item) =>
                                item.preCheckInId === row.preCheckInId
                                  ? {
                                      ...item,
                                      status: result.email.status,
                                      lastSentAt: result.email.sentAt ?? item.lastSentAt,
                                      lastError: result.email.error,
                                    }
                                  : item,
                              ),
                            );
                            setNotice(
                              result.email.status === "sent" || result.email.status === "delivered"
                                ? `Invitation sent to ${row.email || row.visitorName}.`
                                : result.email.error ?? "The invitation email could not be sent.",
                            );
                          })
                          .catch((err: unknown) => {
                            setNotice(
                              err instanceof ApiError
                                ? err.message
                                : "The invitation email could not be sent.",
                            );
                          })
                          .finally(() => setBusy(null));
                      }}
                    >
                      Resend invitation
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
