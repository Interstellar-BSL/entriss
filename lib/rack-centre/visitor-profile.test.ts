import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  deviceComplianceIcon,
  fingerprintComplianceIcon,
  hseComplianceIcon,
  identityComplianceIcon,
  pickCurrentVisit,
  readDeclaredDevices,
  verificationEyebrow,
} from "./visitor-profile";

const now = new Date("2026-12-12T10:00:00.000Z");

describe("verificationEyebrow", () => {
  it("reserves Verified visitor for an accepted verification", () => {
    assert.equal(verificationEyebrow("Verified"), "Verified visitor");
    assert.equal(verificationEyebrow("Not started"), "Not verified");
    assert.equal(verificationEyebrow("Pending"), "Pending verification");
    assert.equal(verificationEyebrow("Failed"), "Verification failed");
    assert.equal(verificationEyebrow("Manual review"), "Manual review");
  });
});

describe("compliance icons", () => {
  it("maps stored identity and induction statuses", () => {
    assert.deepEqual(identityComplianceIcon("Verified"), { tone: "success", icon: "check" });
    assert.deepEqual(identityComplianceIcon("Pending"), { tone: "info", icon: "clock" });
    assert.deepEqual(identityComplianceIcon("Manual review"), { tone: "warning", icon: "alert" });
    assert.deepEqual(identityComplianceIcon("Failed"), { tone: "danger", icon: "alert-circle" });
    assert.deepEqual(identityComplianceIcon("Not started"), { tone: "neutral", icon: "minus" });
    assert.deepEqual(hseComplianceIcon("Valid"), { tone: "success", icon: "check" });
    assert.deepEqual(hseComplianceIcon("Expiring soon"), { tone: "warning", icon: "alert" });
    assert.deepEqual(hseComplianceIcon("Expired"), { tone: "danger", icon: "alert-circle" });
    assert.deepEqual(hseComplianceIcon("Not started"), { tone: "neutral", icon: "minus" });
  });

  it("keeps a missing fingerprint and a missing device declaration neutral", () => {
    assert.deepEqual(fingerprintComplianceIcon("Not available"), { tone: "neutral", icon: "minus" });
    assert.deepEqual(fingerprintComplianceIcon("Enrolled"), { tone: "success", icon: "check" });
    assert.deepEqual(deviceComplianceIcon(true), { tone: "info", icon: "device" });
    assert.deepEqual(deviceComplianceIcon(false), { tone: "neutral", icon: "minus" });
  });
});

describe("pickCurrentVisit", () => {
  it("prefers the checked-in visit over an ended window", () => {
    const chosen = pickCurrentVisit(
      [
        visit("old", "CHECKED_OUT", "2026-05-01T08:00:00.000Z", "2026-05-01T16:00:00.000Z", "2026-05-01T09:00:00.000Z"),
        visit("here", "CHECKED_IN", "2026-12-12T08:00:00.000Z", "2026-12-12T16:00:00.000Z", "2026-12-12T09:00:00.000Z"),
      ],
      now,
    );
    assert.equal(chosen?.id, "here");
  });

  it("uses the next open visit when nobody is onsite", () => {
    const chosen = pickCurrentVisit(
      [
        visit("ended", "APPROVED", "2026-05-01T08:00:00.000Z", "2026-05-01T16:00:00.000Z", null),
        visit("next", "APPROVED", "2026-12-20T08:00:00.000Z", "2026-12-20T16:00:00.000Z", null),
      ],
      now,
    );
    assert.equal(chosen?.id, "next");
  });
});

describe("readDeclaredDevices", () => {
  it("separates a missing declaration from an empty one", () => {
    assert.deepEqual(readDeclaredDevices({}), { recorded: false, items: [] });
    assert.deepEqual(readDeclaredDevices({ devices: "" }), { recorded: true, items: [] });
    assert.deepEqual(readDeclaredDevices({ devices: "Laptop, mobile phone" }), {
      recorded: true,
      items: ["Laptop", "mobile phone"],
    });
  });
});

function visit(
  id: string,
  status: string,
  start: string,
  end: string,
  checkedInAt: string | null,
) {
  return {
    id,
    status,
    scheduledAt: null,
    windowStart: new Date(start),
    windowEnd: new Date(end),
    checkedInAt: checkedInAt ? new Date(checkedInAt) : null,
    checkedOutAt: status === "CHECKED_OUT" ? new Date(end) : null,
  };
}
