import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  auditEntryMatches,
  emptyAuditCopy,
  operationalEventCode,
  presentAuditEntry,
  type AuditLookups,
} from "./audit-log";

const emptyLookups = (): AuditLookups => ({
  visitors: new Map([["visitor-1", "Ada Okonkwo"]]),
  visits: new Map([
    [
      "visit-1",
      {
        visitorId: "visitor-1",
        visitorName: "Ada Okonkwo",
        requestReference: "REQ0001",
        accessRequestId: "request-1",
      },
    ],
  ]),
  preCheckIns: new Map(),
  identities: new Map(),
  completions: new Map(),
  outbound: new Map(),
  requests: new Map([["request-1", "REQ0001"]]),
  requestsByReference: new Map(),
  requestVisitors: new Map(),
});

describe("operational audit mapping", () => {
  it("maps stored actions onto the operational event names", () => {
    assert.equal(operationalEventCode("visit.checked_in.manual"), "CHECK_IN");
    assert.equal(operationalEventCode("APPROVED_VISIT"), "APPROVAL_GRANTED");
    assert.equal(operationalEventCode("REJECTED_VISIT"), "APPROVAL_REJECTED");
    assert.equal(operationalEventCode("IDENTITY_VERIFICATION_VERIFIED"), "IDENTITY_VERIFIED");
    assert.equal(operationalEventCode("PASSWORD_CHANGED"), null);
  });

  it("presents visitor, request, actor, and outcome without database ids", () => {
    const entry = presentAuditEntry({
      id: "audit-1",
      action: "HSE_COMPLETED",
      resourceType: "hse_completion",
      resourceId: "completion-1",
      metadata: {
        visitorId: "visitor-1",
        visitorName: "Ada Okonkwo",
        requestReference: "REQ0001",
        completedAt: "2026-12-11T14:02:49.197Z",
        expiresAt: "2027-12-11T14:02:49.197Z",
        visitId: "visit-1",
      },
      createdAt: new Date("2026-12-11T14:02:49.197Z"),
      actorName: null,
      lookups: emptyLookups(),
    });

    assert.ok(entry);
    assert.equal(entry.event, "HSE_COMPLETED");
    assert.equal(entry.visitorName, "Ada Okonkwo");
    assert.equal(entry.requestReference, "REQ0001");
    assert.equal(entry.actorName, "Visitor");
    assert.equal(entry.status, "Completed");
    assert.equal(entry.moduleLabel, "HSE");
    assert.equal(entry.outcomeLabel, "Successful");
    assert.equal(entry.outcomeTone, "success");
    assert.match(entry.details, /Ada|REQ0001|Expires/);
    assert.equal(
      entry.facts.some((fact) => fact.value.includes("visitor-1") || fact.value.includes("visit-1")),
      false,
    );
    assert.equal(entry.links.some((link) => link.label === "HSE completion"), true);
    assert.equal(entry.links.some((link) => link.label === "Visitor profile"), true);
    assert.equal(JSON.stringify(entry.links).includes("visitor-1"), false);
  });

  it("combines search across visitor, request, actor, and event", () => {
    const entry = presentAuditEntry({
      id: "audit-2",
      action: "INVITATION_SENT",
      resourceType: "pre_check_in",
      resourceId: "pre-1",
      metadata: { reference: "REQ0009", visitorName: "Ada Okonkwo" },
      createdAt: new Date("2026-12-11T10:00:00.000Z"),
      actorName: "Rack Centre Owner",
      lookups: emptyLookups(),
    });
    assert.ok(entry);
    assert.equal(auditEntryMatches(entry, { q: "req0009" }), true);
    assert.equal(auditEntryMatches(entry, { q: "owner" }), true);
    assert.equal(auditEntryMatches(entry, { event: "INVITATION_SENT", status: "Sent" }), true);
    assert.equal(auditEntryMatches(entry, { module: "Access Requests" }), true);
    assert.equal(auditEntryMatches(entry, { event: "CHECK_IN" }), false);
  });

  it("uses an operational empty state for identity filters", () => {
    assert.equal(
      emptyAuditCopy({ event: "IDENTITY_VERIFIED" }).title,
      "No identity events were recorded during this period.",
    );
  });
});
