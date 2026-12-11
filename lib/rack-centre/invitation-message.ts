import { formatDisplayDateTime } from "@/lib/datetime/display";
import type { EmailMessage } from "@/lib/notifications/channels/email.message";

export type InvitationEmailStatus =
  | "pending"
  | "sent"
  | "delivered"
  | "failed"
  | "not_sent";

export type InvitationEmailReceipt = {
  status: Exclude<InvitationEmailStatus, "not_sent">;
  sentAt: string | null;
  error: string | null;
};

export type InvitationEmailSnapshot = {
  status: InvitationEmailStatus;
  lastSentAt: string | null;
  lastError: string | null;
};

export function invitationEmailLabel(status: InvitationEmailStatus) {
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

export function appBaseUrl() {
  return (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXTAUTH_URL ??
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

export function formatAccessWindow(start: Date | null, end: Date | null) {
  const from = formatDisplayDateTime(start);
  const to = formatDisplayDateTime(end);
  if (from && to) {
    return `${from} – ${to}`;
  }
  if (to) {
    return `Until ${to}`;
  }
  if (from) {
    return `From ${from}`;
  }
  return "Not set";
}

export function siteLabel(input: {
  branchName?: string | null;
  locationCode?: string | null;
  organizationName: string;
}) {
  return input.branchName?.trim() || input.locationCode?.trim() || input.organizationName;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildPreCheckInInvitationEmail(input: {
  visitorName: string;
  reference: string;
  site: string;
  accessWindow: string;
  link: string;
  organizationName: string;
}): EmailMessage {
  const visitorName = input.visitorName.trim() || "Visitor";
  const subject = `Complete pre-check-in for ${input.reference}`;
  const lines = [
    `Hello ${visitorName},`,
    "",
    `Your visit to ${input.site} is approved. Complete pre-check-in before you arrive.`,
    "",
    `Access request: ${input.reference}`,
    `Site: ${input.site}`,
    `Access window: ${input.accessWindow}`,
    "",
    `Pre-check-in: ${input.link}`,
    "",
    "This link is for you only. Facility access is granted when you arrive and check in.",
  ];
  const html = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#f4f7fb;font-family:system-ui,-apple-system,sans-serif;color:#142033;">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
      <tr>
        <td align="center" style="padding:28px 16px;">
          <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;background:#ffffff;border:1px solid #d5e0ea;border-radius:12px;">
            <tr>
              <td style="padding:28px 32px;border-top:4px solid #0b3a5b;">
                <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.04em;text-transform:uppercase;color:#5d7286;">${escapeHtml(input.organizationName)}</p>
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">Complete your pre-check-in</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello ${escapeHtml(visitorName)}, your visit to ${escapeHtml(input.site)} is approved. Complete pre-check-in before you arrive.</p>
                <ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.7;">
                  <li>Access request: ${escapeHtml(input.reference)}</li>
                  <li>Site: ${escapeHtml(input.site)}</li>
                  <li>Access window: ${escapeHtml(input.accessWindow)}</li>
                </ul>
                <p style="margin:0 0 20px;">
                  <a href="${escapeHtml(input.link)}" style="display:inline-block;padding:12px 18px;background:#0b3a5b;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Complete pre-check-in</a>
                </p>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#3d5163;">This link is for you only. Facility access is granted when you arrive and check in.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  return {
    to: "",
    subject,
    html,
    text: lines.join("\n"),
  };
}

export function redactInvitationError(message: string, token: string) {
  const cleaned = token ? message.split(token).join("[redacted]") : message;
  return cleaned.slice(0, 500);
}

export function invitationAuditMetadata(input: {
  visitorId: string;
  reference: string;
  toEmail: string;
  status: "sent" | "delivered";
  preCheckInId: string;
}) {
  return {
    visitorId: input.visitorId,
    reference: input.reference,
    toEmail: input.toEmail,
    status: input.status,
    preCheckInId: input.preCheckInId,
  };
}

export function snapshotFromLogs(
  logs: Array<{
    status: string;
    sentAt: Date | null;
    createdAt: Date;
    lastError: string | null;
  }>,
): InvitationEmailSnapshot {
  if (logs.length === 0) {
    return { status: "not_sent", lastSentAt: null, lastError: null };
  }
  const ordered = [...logs].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  const latest = ordered[0];
  const status = normalizeStatus(latest.status);
  const sent = ordered.find((row) => row.sentAt && (row.status === "sent" || row.status === "delivered"));
  return {
    status,
    lastSentAt: sent?.sentAt?.toISOString() ?? null,
    lastError: status === "failed" ? latest.lastError : null,
  };
}

function normalizeStatus(status: string): InvitationEmailStatus {
  if (status === "pending" || status === "sent" || status === "delivered" || status === "failed") {
    return status;
  }
  return "not_sent";
}
