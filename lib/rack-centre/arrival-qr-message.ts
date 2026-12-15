import type { EmailMessage } from "@/lib/notifications/channels/email.message";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildArrivalQrEmail(input: {
  visitorName: string;
  reference: string;
  site: string;
  accessWindow: string;
  organizationName: string;
  qrImageDataUrl: string;
}): EmailMessage {
  const visitorName = input.visitorName.trim() || "Visitor";
  const subject = `Your Rack Centre arrival QR — ${input.reference}`;
  const lines = [
    `Hello ${visitorName},`,
    "",
    "Your pre-check-in is complete. Present this QR code when you arrive.",
    "",
    `Access request: ${input.reference}`,
    `Site: ${input.site}`,
    `Access window: ${input.accessWindow}`,
    "",
    "Arrival instructions:",
    "- Bring a valid photo ID.",
    "- Proceed to the visitor entrance.",
    "- Scan this QR at the self-service kiosk or show it at reception.",
    "",
    "This QR is for you only. Facility access is granted only after check-in.",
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
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">Your arrival QR is ready</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hello ${escapeHtml(visitorName)}, your pre-check-in is complete. Present this QR when you arrive at ${escapeHtml(input.site)}.</p>
                <ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.7;">
                  <li>Access request: ${escapeHtml(input.reference)}</li>
                  <li>Site: ${escapeHtml(input.site)}</li>
                  <li>Access window: ${escapeHtml(input.accessWindow)}</li>
                </ul>
                <p style="margin:0 0 12px;font-weight:600;color:#0b3a5b;">Arrival QR code</p>
                <img src="cid:arrival-qr" alt="Arrival QR code" width="220" height="220" style="border:1px solid #e5e7eb;border-radius:8px;" />
                <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#3d5163;">Bring a valid photo ID. Proceed to the visitor entrance and scan this code at the self-service kiosk, or show it at reception. Facility access is granted only after check-in.</p>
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
  inlineAttachments: [
    {
      filename: "arrival-qr.png",
      contentType: "image/png",
      contentId: "arrival-qr",
      contentBytes: input.qrImageDataUrl.split(",")[1] ?? "",
    },
  ],
};
}
