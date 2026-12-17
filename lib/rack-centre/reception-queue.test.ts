import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evaluateAccessWindow } from "@/lib/rack-centre/access-window";
import {
  arrivalStatusLabel,
  arrivedShare,
  cardMatches,
  compareReceptionCards,
  confirmProcessingDecision,
  confirmProcessingNotice,
  countsAsExpected,
  inReceptionView,
  isAwaitingProcessing,
  isExpectedQueue,
  isOnsite,
  arrivalDuring,
  lagosDayRange,
  presentIntegration,
  receptionSystemsHeadline,
  syncLabel,
  type ReceptionFacts,
  type ReceptionQueueCard,
} from "@/lib/rack-centre/reception-queue";

const now = new Date("2026-12-12T12:00:00.000Z");
const today = lagosDayRange(now);

function facts(patch: Partial<ReceptionFacts> = {}): ReceptionFacts {
  return {
    status: "APPROVED",
    checkedInAt: null,
    checkedOutAt: null,
    windowStart: new Date("2026-12-12T08:00:00.000Z"),
    windowEnd: new Date("2026-12-12T15:00:00.000Z"),
    scheduledAt: null,
    identity: "Verified",
    hse: "Valid",
    identityRequired: false,
    hseRequired: false,
    hseAllowsCheckIn: true,
    windowDecision: { allowed: true, message: "" },
    ...patch,
  };
}

function card(patch: Partial<ReceptionQueueCard> = {}): ReceptionQueueCard {
  return {
    visitId: "v",
    visitorId: "visitor",
    requestId: "request",
    name: "Amara Okafor",
    company: "Vertex Energy",
    reference: "RC-1",
    photoUrl: null,
    location: "Lagos",
    destination: "Lagos",
    accessWindow: "09:00–16:00",
    arrivalLabel: "Expected",
    arrivalTone: "",
    identityLabel: "Verified",
    identityTone: "success",
    hseLabel: "Valid",
    hseTone: "success",
    fingerprintLabel: "Not available",
    fingerprintTone: "",
    fingerprintCaptureLabel: null,
    fingerprintCaptureTone: "",
    biostarSyncLabel: null,
    biostarSyncTone: "",
    biostarUserId: null,
    fingerprintEnrollmentLabel: "Enrollment unavailable",
    fingerprintEnrollmentTone: "",
    biostarAccessLabel: null,
    biostarAccessTone: "",
    confirmAllowed: true,
    confirmReason: null,
    canCheckOut: false,
    awaiting: false,
    expected: true,
    onsite: false,
    arrivedToday: false,
    countsAsExpected: true,
    attention: 2,
    arrivalMs: 0,
    windowStartMs: 1,
    updatedAtMs: 0,
    ...patch,
  };
}

describe("reception queue definitions", () => {
  it("counts an arrived visitor as expected when the window overlaps today", () => {
    const arrived = facts({
      status: "CHECKED_IN",
      checkedInAt: new Date("2026-12-12T09:00:00.000Z"),
    });
    assert.equal(countsAsExpected(arrived, today), true);
    assert.equal(isExpectedQueue(arrived, today), false);
    assert.equal(isAwaitingProcessing(arrived, now), false);
  });

  it("keeps a visitor who has not arrived out of the awaiting queue", () => {
    const waiting = facts({ identity: "Not started", identityRequired: true });
    assert.equal(isAwaitingProcessing(waiting, now), false);
    assert.equal(isExpectedQueue(waiting, today), true);
    assert.equal(arrivalStatusLabel(waiting, now).label, "Expected");
    assert.equal(arrivalStatusLabel(waiting, now).label.includes("Arrived"), false);
  });

  it("does not divide the arrived share by zero", () => {
    assert.equal(arrivedShare(3, 0), "No expected visitors today");
    assert.equal(arrivedShare(11, 18), "61% of expected");
  });

  it("labels a recorded arrival from the timestamp and a failure as needs review", () => {
    const at = new Date(now.getTime() - 8 * 60_000);
    assert.equal(arrivalStatusLabel(facts({ status: "CHECKED_IN", checkedInAt: at }), now).label, "Arrived 8 min ago");
    const failed = facts({
      status: "CHECKED_IN",
      checkedInAt: at,
      identity: "Failed",
    });
    assert.equal(arrivalStatusLabel(failed, now).label, "Needs review");
    assert.equal(isAwaitingProcessing(failed, now), true);
  });

  it("blocks confirm processing when check-in is already recorded or HSE is required", () => {
    const recorded = confirmProcessingDecision(
      facts({ status: "CHECKED_IN", checkedInAt: new Date("2026-12-12T09:00:00.000Z") }),
    );
    assert.equal(recorded.allowed, false);
    assert.match(recorded.reason ?? "", /already recorded/);

    const blocked = confirmProcessingDecision(
      facts({ hseRequired: true, hseAllowsCheckIn: false, hse: "Not started" }),
    );
    assert.equal(blocked.allowed, false);
    assert.match(blocked.reason ?? "", /HSE induction is required/);

    const ready = confirmProcessingDecision(facts());
    assert.equal(ready.allowed, true);
    assert.equal(ready.reason, null);
  });

  it("blocks confirm processing when the access window has ended", () => {
    const decision = evaluateAccessWindow({
      now,
      windowStart: new Date("2026-12-12T08:00:00.000Z"),
      windowEnd: new Date("2026-12-12T10:00:00.000Z"),
    });
    assert.equal(decision.allowed, false);
    if (decision.allowed) {
      return;
    }
    const result = confirmProcessingDecision(facts({ windowDecision: { allowed: false, message: decision.message } }));
    assert.equal(result.allowed, false);
    assert.match(result.reason ?? "", /expired/i);
  });

  it("sorts review ahead of incomplete work, then the latest modification", () => {
    const olderReview = card({
      visitId: "older-review",
      awaiting: true,
      expected: false,
      attention: 0,
      updatedAtMs: 10,
    });
    const newerReview = card({
      visitId: "newer-review",
      awaiting: true,
      expected: false,
      attention: 0,
      updatedAtMs: 30,
    });
    const newerIncomplete = card({
      visitId: "newer-incomplete",
      awaiting: true,
      expected: false,
      attention: 1,
      updatedAtMs: 90,
    });
    const ordered = [newerIncomplete, olderReview, newerReview].sort((left, right) =>
      compareReceptionCards("awaiting", left, right),
    );
    assert.deepEqual(
      ordered.map((item) => item.visitId),
      ["newer-review", "older-review", "newer-incomplete"],
    );
  });

  it("sorts expected and onsite rows by last modification, then id", () => {
    const older = card({ visitId: "b-older", updatedAtMs: 10 });
    const newer = card({ visitId: "a-newer", updatedAtMs: 20 });
    const tieLow = card({ visitId: "m-low", updatedAtMs: 20 });
    const tieHigh = card({ visitId: "z-high", updatedAtMs: 20 });
    const ordered = [older, tieLow, newer, tieHigh].sort((left, right) =>
      compareReceptionCards("expected", left, right),
    );
    assert.deepEqual(
      ordered.map((item) => item.visitId),
      ["z-high", "m-low", "a-newer", "b-older"],
    );
    assert.deepEqual(
      [older, newer].sort((left, right) => compareReceptionCards("onsite", left, right)).map((item) => item.visitId),
      ["a-newer", "b-older"],
    );
  });

  it("counts the headline and the queue as different populations", () => {
    const rows = [
      facts(),
      facts({ status: "CHECKED_IN", checkedInAt: new Date("2026-12-12T09:00:00.000Z") }),
      facts({ status: "CHECKED_IN", checkedInAt: new Date("2026-12-11T09:00:00.000Z") }),
      facts({
        status: "CHECKED_OUT",
        checkedInAt: new Date("2026-12-11T09:00:00.000Z"),
        checkedOutAt: new Date("2026-12-11T18:00:00.000Z"),
      }),
      facts({ status: "CANCELLED" }),
    ];
    const headline = rows.filter((row) => countsAsExpected(row, today)).length;
    const queue = rows.filter((row) => isExpectedQueue(row, today)).length;
    const arrived = rows.filter((row) => arrivalDuring(row, today)).length;
    const onsite = rows.filter((row) => isOnsite(row)).length;
    const awaiting = rows.filter((row) => isAwaitingProcessing(row, now)).length;
    assert.equal(headline, 4);
    assert.equal(queue, 1);
    assert.equal(headline - queue, 3);
    assert.equal(arrived, 1);
    assert.equal(onsite, 2);
    assert.equal(awaiting, 0);
  });

  it("filters the full population by name, company, and reference", () => {
    const rows = [
      card({ name: "Amara Okafor", company: "Vertex Energy", reference: "RC-1" }),
      card({ visitId: "b", name: "Tunde Balogun", company: "Nimbus", reference: "RC-2", expected: true }),
    ];
    assert.equal(rows.filter((row) => cardMatches(row, { view: "expected", q: "nimbus" })).length, 1);
    assert.equal(rows.filter((row) => cardMatches(row, { view: "expected", q: "rc-1" })).length, 1);
    assert.equal(inReceptionView(rows[0], "awaiting"), false);
  });

  it("keeps onsite and awaiting as overlapping views", () => {
    const visitor = card({ awaiting: true, onsite: true, expected: false, canCheckOut: true, arrivalMs: now.getTime() });
    assert.equal(inReceptionView(visitor, "awaiting"), true);
    assert.equal(inReceptionView(visitor, "onsite"), true);
    assert.equal(inReceptionView(card({ onsite: true, awaiting: false }), "onsite"), true);
    assert.equal(inReceptionView(card({ onsite: false, expected: true }), "onsite"), false);
  });

  it("uses one concise notice when identity and HSE both block check-in", () => {
    const notice = confirmProcessingNotice(
      facts({
        identity: "Not started",
        identityRequired: true,
        hse: "Not started",
        hseRequired: true,
        hseAllowsCheckIn: false,
      }),
    );
    assert.equal(notice, "Identity verification and HSE induction must be completed before check-in.");
  });

  it("does not present an untested connector as connected or recently synced", () => {
    assert.deepEqual(presentIntegration({ key: "biostar", storedStatus: "CONNECTED" }), {
      status: "Pending configuration",
      tone: "warning",
    });
    assert.equal(presentIntegration({ key: "kantech", storedStatus: "DISCONNECTED" }).status, "Not connected");
    assert.equal(presentIntegration({ key: "hid", storedStatus: null }).status, "Pending configuration");
    assert.equal(syncLabel(null, now), "Never synced");
    assert.equal(syncLabel(new Date(now.getTime() - 20_000), now), "Last sync · just now");
    assert.equal(receptionSystemsHeadline(["Pending configuration", "Pending configuration", "Pending configuration"]).label, "Access control integrations pending");
    assert.equal(receptionSystemsHeadline(["Connected", "Connected", "Connected"]).label, "Systems operational");
  });
});
