import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decideVisitProjection, projectionPurpose } from "./visit-projection";

const branches = [
  { id: "branch-lagos", code: "LOS", slug: "lagos", name: "Lagos" },
  { id: "branch-abuja", code: "ABJ", slug: "abuja", name: "Abuja" },
];
const hosts = [
  { id: "host-ada", name: "Ada Okonkwo" },
  { id: "host-jide", name: "Jide Bello" },
];
const createdAt = new Date("2026-12-01T08:00:00.000Z");

describe("decideVisitProjection", () => {
  it("uses the request branch and an exact host name", () => {
    const decision = decideVisitProjection({
      branchId: "branch-lagos",
      locationCode: null,
      hostMemberId: null,
      hostLabel: "Ada Okonkwo",
      windowStart: new Date("2026-12-10T09:00:00.000Z"),
      createdAt,
      branches,
      hosts,
      fallbackBranchId: null,
      fallbackHostMemberId: null,
    });
    assert.equal(decision.ok, true);
    if (!decision.ok) {
      return;
    }
    assert.equal(decision.branchId, "branch-lagos");
    assert.equal(decision.hostMemberId, "host-ada");
    assert.equal(decision.branchSource, "request");
    assert.equal(decision.hostSource, "match");
    assert.equal(decision.scheduledAt.toISOString(), "2026-12-10T09:00:00.000Z");
  });

  it("matches a location code and falls back for an unknown host", () => {
    const decision = decideVisitProjection({
      branchId: null,
      locationCode: "abj",
      hostMemberId: null,
      hostLabel: "Someone Else",
      windowStart: null,
      createdAt,
      branches,
      hosts,
      fallbackBranchId: null,
      fallbackHostMemberId: "host-jide",
    });
    assert.equal(decision.ok, true);
    if (!decision.ok) {
      return;
    }
    assert.equal(decision.branchId, "branch-abuja");
    assert.equal(decision.branchSource, "match");
    assert.equal(decision.hostMemberId, "host-jide");
    assert.equal(decision.hostSource, "fallback");
    assert.equal(decision.scheduledAt.toISOString(), createdAt.toISOString());
  });

  it("uses the only branch and host when nothing else matches", () => {
    const decision = decideVisitProjection({
      branchId: null,
      locationCode: null,
      hostMemberId: null,
      hostLabel: null,
      windowStart: null,
      createdAt,
      branches: [branches[0]],
      hosts: [hosts[0]],
      fallbackBranchId: null,
      fallbackHostMemberId: null,
    });
    assert.equal(decision.ok, true);
    if (!decision.ok) {
      return;
    }
    assert.equal(decision.branchSource, "only-candidate");
    assert.equal(decision.hostSource, "only-candidate");
  });

  it("refuses to guess when several branches and hosts remain", () => {
    const decision = decideVisitProjection({
      branchId: null,
      locationCode: "unknown",
      hostMemberId: null,
      hostLabel: "Unknown Person",
      windowStart: null,
      createdAt,
      branches,
      hosts,
      fallbackBranchId: null,
      fallbackHostMemberId: null,
    });
    assert.equal(decision.ok, false);
  });
});

describe("projectionPurpose", () => {
  it("keeps the company and reference together", () => {
    assert.equal(projectionPurpose("REQ1", "FCMB"), "FCMB · REQ1");
  });
});
