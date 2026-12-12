"use client";

import { useEffect, useId, useState } from "react";
import { z } from "zod";

import { formatLagosStamp } from "@/lib/rack-centre/request-window-status";
import {
  invitationQueueLabel,
  invitationSendKind,
  type InvitationMenuAction,
} from "@/lib/rack-centre/invitation-actions";
import {
  issuePreCheckInLink,
  resendPreCheckInInvitation,
  revokePreCheckInLink,
  saveRequestVisitorEmail,
  sendNewPreCheckInInvitation,
} from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";
import type { AccessRequestVisitorSummary } from "@/lib/services/access-request.service";

export type InvitationDialog =
  | { type: "contact"; visitorIds: string[]; followUp: "send" | "send-new" | "close" }
  | { type: "send"; selectedIds: string[] | "eligible" }
  | { type: "resend"; visitorId: string }
  | { type: "send-new"; visitorId: string }
  | { type: "revoke"; visitorId: string };

const MENU_LABEL: Record<InvitationMenuAction, string> = {
  send: "Send Invitation",
  resend: "Resend Invitation",
  "send-new": "Send New Invitation",
  revoke: "Revoke Invitation",
};

export function invitationActionLabel(action: InvitationMenuAction) {
  return MENU_LABEL[action];
}

function emailProblem(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Enter an email address.";
  }
  if (!z.email().safeParse(trimmed).success) {
    return "Enter a valid email address.";
  }
  return null;
}

function receiptMessage(email: string | null, status: string, error: string | null) {
  if (status === "sent" || status === "delivered") {
    return `Sent to ${email || "the visitor"}.`;
  }
  if (status === "pending") {
    return "Pending.";
  }
  return error ?? "Failed.";
}

export function InvitationDialogs({
  requestId,
  visitors,
  dialog,
  onClose,
  onReload,
  onContactsSaved,
}: {
  requestId: string;
  visitors: AccessRequestVisitorSummary[];
  dialog: InvitationDialog;
  onClose: () => void;
  onReload: () => Promise<void>;
  onContactsSaved: (followUp: "send" | "send-new" | "close", visitorId: string | null) => void;
}) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>(() =>
    dialog.type === "send"
      ? dialog.selectedIds === "eligible"
        ? visitors.filter((visitor) => invitationSendKind(visitor)).map((visitor) => visitor.id)
        : dialog.selectedIds
      : [],
  );
  const [results, setResults] = useState<Array<{ id: string; name: string; ok: boolean; message: string }> | null>(null);
  const [phase, setPhase] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [phaseMessage, setPhaseMessage] = useState<string | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const contactVisitors =
    dialog.type === "contact"
      ? visitors.filter((visitor) => dialog.visitorIds.includes(visitor.id))
      : [];
  const subject =
    dialog.type === "resend" || dialog.type === "send-new" || dialog.type === "revoke"
      ? visitors.find((visitor) => visitor.id === dialog.visitorId) ?? null
      : null;

  async function saveContacts() {
    if (busy || dialog.type !== "contact") {
      return;
    }
    const followUp = dialog.followUp;
    const visitorId = dialog.visitorIds[0] ?? null;
    const nextErrors: Record<string, string> = {};
    for (const visitor of contactVisitors) {
      const problem = emailProblem(emails[visitor.id] ?? "");
      if (problem) {
        nextErrors[visitor.id] = problem;
      }
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    setBusy(true);
    const failures: Record<string, string> = {};
    for (const visitor of contactVisitors) {
      try {
        await saveRequestVisitorEmail(requestId, visitor.id, (emails[visitor.id] ?? "").trim());
      } catch (err) {
        failures[visitor.id] = err instanceof ApiError ? err.message : "Could not save this email address.";
      }
    }
    setFieldErrors(failures);
    setBusy(false);
    if (Object.keys(failures).length > 0) {
      return;
    }
    await onReload();
    onContactsSaved(followUp, visitorId);
  }

  async function sendSelected() {
    if (busy || dialog.type !== "send" || results) {
      return;
    }
    const chosen = visitors.filter((visitor) => selected.includes(visitor.id) && invitationSendKind(visitor));
    if (chosen.length === 0) {
      return;
    }
    setBusy(true);
    const next: Array<{ id: string; name: string; ok: boolean; message: string }> = [];
    for (const visitor of chosen) {
      const kind = invitationSendKind(visitor);
      try {
        const issued =
          kind === "send-new"
            ? await sendNewPreCheckInInvitation(requestId, visitor.id)
            : await issuePreCheckInLink(requestId, visitor.id);
        const ok = issued.email.status === "sent" || issued.email.status === "delivered" || issued.email.status === "pending";
        next.push({
          id: visitor.id,
          name: visitor.name,
          ok,
          message: receiptMessage(visitor.email, issued.email.status, issued.email.error),
        });
      } catch (err) {
        next.push({
          id: visitor.id,
          name: visitor.name,
          ok: false,
          message: err instanceof ApiError ? err.message : "Failed.",
        });
      }
    }
    setResults(next);
    setBusy(false);
    await onReload();
  }

  async function confirmResend() {
    if (busy || !subject || dialog.type !== "resend") {
      return;
    }
    setBusy(true);
    setPhase("sending");
    setPhaseMessage(null);
    try {
      const issued = await resendPreCheckInInvitation(requestId, subject.id, { acknowledgeReplacement: true });
      const ok = issued.email.status === "sent" || issued.email.status === "delivered";
      setPhase(ok ? "sent" : issued.email.status === "pending" ? "sending" : "failed");
      setPhaseMessage(receiptMessage(subject.email, issued.email.status, issued.email.error));
      await onReload();
    } catch (err) {
      setPhase("failed");
      setPhaseMessage(err instanceof ApiError ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSendNew() {
    if (busy || !subject || dialog.type !== "send-new") {
      return;
    }
    setBusy(true);
    setPhase("sending");
    try {
      const issued = await sendNewPreCheckInInvitation(requestId, subject.id);
      const ok = issued.email.status === "sent" || issued.email.status === "delivered" || issued.email.status === "pending";
      setPhase(ok ? "sent" : "failed");
      setPhaseMessage(receiptMessage(subject.email, issued.email.status, issued.email.error));
      await onReload();
    } catch (err) {
      setPhase("failed");
      setPhaseMessage(err instanceof ApiError ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRevoke() {
    if (busy || !subject || dialog.type !== "revoke") {
      return;
    }
    setBusy(true);
    try {
      await revokePreCheckInLink(requestId, subject.id);
      setPhase("sent");
      setPhaseMessage("The invitation link has been revoked.");
      await onReload();
    } catch (err) {
      setPhase("failed");
      setPhaseMessage(err instanceof ApiError ? err.message : "Could not revoke the invitation link.");
    } finally {
      setBusy(false);
    }
  }

  const title =
    dialog.type === "contact"
      ? "Complete Visitor Contact Details"
      : dialog.type === "send"
        ? "Send Visitor Invitations"
        : dialog.type === "resend"
          ? "Resend Invitation"
          : dialog.type === "send-new"
            ? "Send New Invitation"
            : "Revoke Invitation?";

  const eligibleCount = visitors.filter((visitor) => invitationSendKind(visitor)).length;
  const sentCount = results?.filter((result) => result.ok).length ?? 0;

  return (
    <div className="invite-scrim" onMouseDown={busy ? undefined : onClose}>
      <div
        className="invite-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id={titleId}>{title}</h2>
        {dialog.type === "contact" ? (
          <>
            <p>Add the missing email address before an invitation can be sent. An address already stored on a visitor is left as it is.</p>
            <ul className="invite-list">
              {contactVisitors.map((visitor) => (
                <li key={visitor.id}>
                  <div>
                    <strong>{visitor.name}</strong>
                    <small>{visitor.company?.trim() || "Company not specified"}</small>
                  </div>
                  <label className="invite-field">
                    <span>Email address</span>
                    <input
                      type="email"
                      value={emails[visitor.id] ?? ""}
                      autoComplete="off"
                      disabled={busy}
                      aria-invalid={Boolean(fieldErrors[visitor.id])}
                      onChange={(event) => {
                        setEmails((current) => ({ ...current, [visitor.id]: event.target.value }));
                        setFieldErrors((current) => ({ ...current, [visitor.id]: "" }));
                      }}
                    />
                    {fieldErrors[visitor.id] ? <em>{fieldErrors[visitor.id]}</em> : null}
                  </label>
                </li>
              ))}
            </ul>
            <div className="invite-actions">
              <button type="button" className="btn" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void saveContacts()}>
                {busy ? "Saving..." : "Save"}
              </button>
            </div>
          </>
        ) : null}
        {dialog.type === "send" ? (
          <>
            {results ? (
              <>
                <p>
                  {sentCount === 0
                    ? "No invitations were sent."
                    : `${sentCount} of ${results.length} invitation ${results.length === 1 ? "attempt was" : "attempts were"} accepted.`}
                </p>
                <ul className="invite-list">
                  {results.map((result) => (
                    <li key={result.id}>
                      <div>
                        <strong>{result.name}</strong>
                        <small>{result.ok ? result.message : result.message}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p>
                  {eligibleCount === 0
                    ? "No visitor on this request can receive an invitation. Visitors who already have a valid invitation are left unchanged."
                    : "Choose who should receive an invitation. Visitors who already have a valid invitation are not included."}
                </p>
                <ul className="invite-list">
                  {visitors.map((visitor) => {
                    const kind = invitationSendKind(visitor);
                    const checked = selected.includes(visitor.id);
                    return (
                      <li key={visitor.id}>
                        {kind ? (
                          <label className="invite-check">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={busy}
                              onChange={() =>
                                setSelected((current) =>
                                  current.includes(visitor.id)
                                    ? current.filter((id) => id !== visitor.id)
                                    : [...current, visitor.id],
                                )
                              }
                            />
                            <span>
                              <strong>{visitor.name}</strong>
                              <small>
                                {visitor.company?.trim() || "Company not specified"}
                                {" · "}
                                {visitor.email}
                              </small>
                            </span>
                          </label>
                        ) : (
                          <div>
                            <strong>{visitor.name}</strong>
                            <small>
                              {visitor.company?.trim() || "Company not specified"}
                              {visitor.email ? ` · ${visitor.email}` : ""}
                            </small>
                          </div>
                        )}
                        <em className="invite-state">{invitationQueueLabel(visitor)}</em>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <div className="invite-actions">
              <button type="button" className="btn" disabled={busy} onClick={onClose}>
                {results ? "Close" : "Cancel"}
              </button>
              {results ? null : (
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy || selected.length === 0 || eligibleCount === 0}
                  onClick={() => void sendSelected()}
                >
                  {busy ? "Sending..." : "Send Invitations"}
                </button>
              )}
            </div>
          </>
        ) : null}
        {dialog.type === "resend" && subject ? (
          <>
            <p>
              The original link is stored only as a hash, so it cannot be sent again. Sending again issues a new link.
              The previous link will stop working. Saved registration, identity verification, HSE, and the visit stay in place.
            </p>
            <p>
              {subject.name}
              {subject.invitationLastSentAt
                ? ` · Last sent ${formatLagosStamp(subject.invitationLastSentAt)}`
                : ""}
            </p>
            {busy ? <p>Sending...</p> : null}
            {phaseMessage && !busy ? (
              <p role="status">
                {phase === "sent" ? `Sent. ${phaseMessage}` : phase === "failed" ? `Failed. ${phaseMessage}` : phaseMessage}
              </p>
            ) : null}
            <div className="invite-actions">
              <button type="button" className="btn" disabled={busy} onClick={onClose}>
                {phase === "idle" ? "Cancel" : "Close"}
              </button>
              {phase === "idle" ? (
                <button type="button" className="btn primary" disabled={busy} onClick={() => void confirmResend()}>
                  Resend Invitation
                </button>
              ) : null}
            </div>
          </>
        ) : null}
        {dialog.type === "send-new" && subject ? (
          <>
            <p>
              This sends a new invitation to {subject.name}. The visitor and visit stay in place. Completed registration,
              identity verification, and HSE records are not reset.
            </p>
            {busy ? <p>Sending...</p> : null}
            {phaseMessage ? <p role="status">{phase === "sent" ? `Sent. ${phaseMessage}` : phase === "failed" ? `Failed. ${phaseMessage}` : phaseMessage}</p> : null}
            <div className="invite-actions">
              <button type="button" className="btn" disabled={busy} onClick={onClose}>
                {phase === "idle" ? "Cancel" : "Close"}
              </button>
              {phase === "idle" ? (
                <button type="button" className="btn primary" disabled={busy} onClick={() => void confirmSendNew()}>
                  Send New Invitation
                </button>
              ) : null}
            </div>
          </>
        ) : null}
        {dialog.type === "revoke" && subject ? (
          <>
            <p>This will invalidate the visitor&apos;s current pre-check-in link. The visitor will need a new invitation to continue registration.</p>
            {phaseMessage ? <p role="status">{phaseMessage}</p> : null}
            <div className="invite-actions">
              <button type="button" className="btn" disabled={busy} onClick={onClose}>
                {phase === "idle" ? "Cancel" : "Close"}
              </button>
              {phase === "idle" ? (
                <button type="button" className="btn primary" disabled={busy} onClick={() => void confirmRevoke()}>
                  {busy ? "Revoking..." : "Revoke Invitation"}
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
