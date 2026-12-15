import assert from "node:assert/strict";
import test from "node:test";

import { findVisitByVisitorDetailsSchema } from "@/lib/validations/operations";

import {
  accessWindowSummary,
  deviceDeclarationLabel,
  kioskCheckoutEligibility,
  kioskJourneyStates,
  kioskLookupInput,
  kioskVisitEligibility,
} from "./kiosk-find-visit";

const now = new Date("2026-12-12T13:00:00.000Z");

test("requires at least one lookup field and keeps the visitor match", () => {
  const empty = { reference: "", name: " ", email: "", phone: "" };
  assert.equal(kioskLookupInput(empty).ok, false);
  const email = kioskLookupInput({ reference: "", name: "", email: "Ada@Rack.example", phone: "" });
  assert.equal(email.ok, true);
  if (email.ok) {
    assert.equal(email.criteria.email, "ada@rack.example");
    assert.equal(email.criteria.name, undefined);
    assert.equal(email.criteria.reference, undefined);
  }
  assert.equal(kioskLookupInput({ reference: "", name: "", email: "not-an-email", phone: "" }).ok, false);
  assert.equal(kioskLookupInput({ reference: "", name: "", email: "", phone: "123" }).ok, false);
  const referenceOnly = kioskLookupInput({
    reference: "REQ0000058014",
    name: "",
    email: "",
    phone: "",
  });
  assert.equal(referenceOnly.ok, false);
  if (!referenceOnly.ok) {
    assert.match(referenceOnly.message, /together with the request reference/);
  }
  const referenceAndName = kioskLookupInput({
    reference: "REQ0000058014",
    name: "Tope",
    email: "",
    phone: "",
  });
  assert.equal(referenceAndName.ok, true);
  if (referenceAndName.ok) {
    assert.equal(referenceAndName.criteria.reference, "REQ0000058014");
    assert.equal(referenceAndName.criteria.name, "Tope");
  }
  assert.equal(findVisitByVisitorDetailsSchema.safeParse({ reference: "REQ0000058014" }).success, false);
  assert.equal(findVisitByVisitorDetailsSchema.safeParse({ name: "Tope" }).success, true);
});

test("checkout eligibility lists only checked-in request-linked visits", () => {
  assert.equal(
    kioskCheckoutEligibility({
      status: "CHECKED_IN",
      odooAccessRequestId: "req",
      checkedInAt: now,
    }).listed,
    true,
  );
  assert.equal(
    kioskCheckoutEligibility({
      status: "APPROVED",
      odooAccessRequestId: "req",
    }).listed,
    false,
  );
  assert.equal(
    kioskCheckoutEligibility({
      status: "CHECKED_OUT",
      odooAccessRequestId: "req",
      checkedOutAt: now,
    }).listed,
    false,
  );
  assert.equal(
    kioskCheckoutEligibility({
      status: "CHECKED_IN",
      odooAccessRequestId: null,
      checkedInAt: now,
    }).listed,
    false,
  );
});

test("hides cancelled, checked-out, and unlinked visits", () => {
  assert.equal(
    kioskVisitEligibility(
      { status: "APPROVED", odooAccessRequestId: null, windowStart: now, windowEnd: now },
      now,
    ).listed,
    false,
  );
  assert.equal(
    kioskVisitEligibility(
      { status: "CANCELLED", odooAccessRequestId: "req", windowStart: now, windowEnd: now },
      now,
    ).listed,
    false,
  );
  assert.equal(
    kioskVisitEligibility(
      {
        status: "APPROVED",
        odooAccessRequestId: "req",
        checkedOutAt: now,
        windowStart: now,
        windowEnd: now,
      },
      now,
    ).listed,
    false,
  );
  assert.equal(
    kioskVisitEligibility(
      {
        status: "CHECKED_OUT",
        odooAccessRequestId: "req",
        checkedOutAt: now,
        windowStart: now,
        windowEnd: now,
      },
      now,
    ).status,
    "Already checked out",
  );
});

test("describes the access window without treating a future visit as ready", () => {
  const start = new Date("2026-12-13T08:00:00.000Z");
  const end = new Date("2026-12-13T16:00:00.000Z");
  const eligibility = kioskVisitEligibility(
    { status: "APPROVED", odooAccessRequestId: "req", windowStart: start, windowEnd: end },
    now,
  );
  assert.equal(eligibility.listed, true);
  assert.equal(eligibility.status, "Not yet open");
  const summary = accessWindowSummary({ windowStart: start, windowEnd: end }, now);
  assert.equal(summary.allowed, false);
  assert.match(summary.value, /^Opens /);
});

test("marks an open approved visit ready and a checked-in visit separately", () => {
  const start = new Date("2026-12-12T08:00:00.000Z");
  const end = new Date("2026-12-12T18:00:00.000Z");
  assert.equal(
    kioskVisitEligibility(
      { status: "APPROVED", odooAccessRequestId: "req", windowStart: start, windowEnd: end },
      now,
    ).status,
    "Ready to check in",
  );
  assert.equal(
    kioskVisitEligibility(
      { status: "CHECKED_IN", odooAccessRequestId: "req", checkedInAt: now, windowStart: start, windowEnd: end },
      now,
    ).status,
    "Already checked in",
  );
});

test("advances fingerprint and check-in journey steps without claiming enrollment", () => {
  assert.deepEqual(kioskJourneyStates("identify"), [
    "current",
    "pending",
    "pending",
    "pending",
  ]);
  assert.deepEqual(kioskJourneyStates("confirm"), [
    "completed",
    "current",
    "pending",
    "pending",
  ]);
  assert.equal(kioskJourneyStates("validate", "validate")[1], "blocked");
  assert.equal(kioskJourneyStates("validate", "validate")[2], "pending");
  assert.equal(kioskJourneyStates("fingerprint")[2], "current");
  assert.equal(kioskJourneyStates("checkin")[2], "completed");
  assert.equal(kioskJourneyStates("checkin")[3], "current");
  assert.equal(kioskJourneyStates("success")[2], "completed");
  assert.equal(kioskJourneyStates("success")[3], "completed");
});

test("does not invent a device count", () => {
  assert.equal(
    deviceDeclarationLabel({ summary: "Not recorded", visitId: "visit", items: [] }),
    "Not recorded",
  );
  assert.equal(
    deviceDeclarationLabel({
      summary: "3 devices",
      visitId: "visit",
      items: [{ visitId: "visit", type: "No devices declared" }],
    }),
    "No devices declared",
  );
  assert.equal(
    deviceDeclarationLabel({
      summary: "Not recorded",
      visitId: "visit",
      items: [
        { visitId: "visit", type: "Laptop" },
        { visitId: "other", type: "Phone" },
      ],
    }),
    "1 declared",
  );
});
