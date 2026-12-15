import { formatDisplayDateTime } from "@/lib/datetime/display";
import type { EmailMessage } from "@/lib/notifications/channels/email.message";

export const HSE_MANAGER_COMPLETION_EMAIL = "HSE_MANAGER_COMPLETION";

export type HseManagerEmailFacts = {
  visitorName: string;
  company: string | null;
  requestReference: string | null;
  completedAt: string | null;
  expiresAt: string | null;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Builds the HSE Manager completion notice. Never includes NIN or biometrics. */
export function buildHseManagerCompletionEmail(input: HseManagerEmailFacts): EmailMessage {
  const visitorName = input.visitorName.trim() || "Visitor";
  const company = input.company?.trim() || "—";
  const reference = input.requestReference?.trim() || "—";
  const completed = formatDisplayDateTime(input.completedAt) ?? "—";
  const expires = formatDisplayDateTime(input.expiresAt) ?? "—";
  const subject = `HSE induction completed · ${reference}`;
  const lines = [
    "A visitor completed the site safety induction.",
    "",
    `Visitor: ${visitorName}`,
    `Company: ${company}`,
    `Access request: ${reference}`,
    `Induction completed: ${completed}`,
    `Induction expires: ${expires}`,
    "",
    "Sensitive identity identifiers are omitted from this notice.",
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
                <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.04em;text-transform:uppercase;color:#5d7286;">HSE Manager notice</p>
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">Induction completed</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">A visitor completed the site safety induction.</p>
                <ul style="margin:0 0 16px;padding-left:18px;font-size:14px;line-height:1.7;">
                  <li>Visitor: ${escapeHtml(visitorName)}</li>
                  <li>Company: ${escapeHtml(company)}</li>
                  <li>Access request: ${escapeHtml(reference)}</li>
                  <li>Induction completed: ${escapeHtml(completed)}</li>
                  <li>Induction expires: ${escapeHtml(expires)}</li>
                </ul>
                <p style="margin:0;font-size:13px;line-height:1.6;color:#3d5163;">Sensitive identity identifiers are omitted from this notice.</p>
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

export function hseManagerEmailIdempotencyKey(completionId: string, toEmail: string) {
  return `hse-completed:${completionId}:${toEmail.trim().toLowerCase()}`;
}
