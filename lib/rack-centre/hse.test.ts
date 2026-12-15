import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hseAllowsCheckIn, hseCompletionNotice, hseDisplayStatus, isExpiringSoon } from "./hse";

const now = new Date("2026-12-10T12:00:00.000Z");

describe("hseDisplayStatus", () => {
  it("keeps a completion inside its validity", () => {
    assert.equal(
      hseDisplayStatus({
        status: "COMPLETED",
        validUntil: new Date("2027-12-10T12:00:00.000Z"),
        now,
      }),
      "Valid",
    );
  });

  it("treats a past validity as expired", () => {
    assert.equal(
      hseDisplayStatus({
        status: "COMPLETED",
        validUntil: new Date("2026-12-01T12:00:00.000Z"),
        now,
      }),
      "Expired",
    );
  });
});

describe("hseAllowsCheckIn", () => {
  it("allows check-in when the organization does not require HSE", () => {
    assert.equal(
      hseAllowsCheckIn({ required: false, status: null, validUntil: null, now }),
      true,
    );
  });

  it("blocks a missing or unfinished induction when HSE is required", () => {
    assert.equal(
      hseAllowsCheckIn({ required: true, status: null, validUntil: null, now }),
      false,
    );
    assert.equal(
      hseAllowsCheckIn({
        required: true,
        status: "IN_PROGRESS",
        validUntil: null,
        now,
      }),
      false,
    );
  });

  it("allows a completed induction that has not expired", () => {
    assert.equal(
      hseAllowsCheckIn({
        required: true,
        status: "COMPLETED",
        validUntil: new Date("2026-12-20T12:00:00.000Z"),
        now,
      }),
      true,
    );
  });
});

describe("hseCompletionNotice", () => {
  it("includes the visitor, request, completion time, and expiry", () => {
    const notice = hseCompletionNotice({
      visitorName: "Ada Okonkwo",
      company: "Entriss POC",
      requestReference: "REQ0001",
      completedAt: "2026-12-11T13:00:00.000Z",
      expiresAt: "2027-12-11T13:00:00.000Z",
    });
    assert.equal(notice.title, "Induction completed");
    assert.match(notice.body, /Ada Okonkwo/);
    assert.match(notice.body, /Entriss POC/);
    assert.match(notice.body, /REQ0001/);
    assert.match(notice.body, /Completed /);
    assert.match(notice.body, /Expires /);
  });
});

describe("isExpiringSoon", () => {
  it("flags a validity inside the next 30 days", () => {
    assert.equal(isExpiringSoon(new Date("2026-12-20T12:00:00.000Z"), now), true);
    assert.equal(isExpiringSoon(new Date("2027-06-01T12:00:00.000Z"), now), false);
  });
});
