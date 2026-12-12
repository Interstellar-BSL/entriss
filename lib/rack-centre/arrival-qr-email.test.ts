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
    assert.match(message.html, /data:image\/png;base64,abc/);
    assert.match(message.html, /Arrival instructions|valid photo ID/i);
    assert.doesNotMatch(message.html, /\bNIN\b/i);
    assert.doesNotMatch(message.text ?? "", /\bNIN\b/i);
  });
});
