import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildArrivalQrEmail } from "./arrival-qr-message";

describe("arrival QR email", () => {
  it("includes visitor, request, site, window, and QR image without identity numbers", () => {
    const message = buildArrivalQrEmail({
      visitorName: "Ada Lovelace",
      reference: "REQ0000058014",
      site: "Lagos — LGS1",
      accessWindow: "12 Dec 2026, 09:00 – 17:00",
      organizationName: "Rack Centre",
      qrImageDataUrl: "data:image/png;base64,abc",
    });

    assert.match(message.subject, /REQ0000058014/);
    assert.match(message.html, /Ada Lovelace/);
    assert.match(message.html, /REQ0000058014/);
    assert.match(message.html, /Lagos — LGS1/);
    // HTML references the inline QR attachment.
assert.match(message.html, /src="cid:arrival-qr"/);

// The matching PNG attachment contains the QR image.
assert.deepEqual(message.inlineAttachments, [
  {
    filename: "arrival-qr.png",
    contentType: "image/png",
    contentId: "arrival-qr",
    contentBytes: "abc",
  },
]);

// The HTML must not contain an embedded Base64 image.
assert.doesNotMatch(message.html, /data:image\/png;base64/);
    assert.match(message.html, /Arrival instructions|valid photo ID/i);
    assert.doesNotMatch(message.html, /\bNIN\b/i);
    assert.doesNotMatch(message.text ?? "", /\bNIN\b/i);
  });
});
