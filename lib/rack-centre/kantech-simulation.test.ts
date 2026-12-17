import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  applyKantechSimulation,
  approvedAreasForSimulation,
  assessKantechVisit,
  KANTECH_CARD_MESSAGE,
  KANTECH_PROVISION_MESSAGE,
  KANTECH_REVOKE_MESSAGE,
  type KantechStore,
  type KantechVisitInput,
  type StoredKantechOperation,
} from "./kantech-simulation";

const NOW = new Date("2026-12-17T10:00:00.000Z");

function visit(overrides: Partial<KantechVisitInput> = {}): KantechVisitInput {
  return {
    organizationId: "org-a",
    visitId: "visit-1",
    visitorId: "visitor-1",
    visitorName: "Samuel Adebanji",
    status: "CHECKED_IN",
    checkedIn: true,
    checkedOut: false,
    hasRequest: true,
    requestApproved: true,
    reference: "AR-100",
    areas: ["Data Hall A"],
    windowStart: "2026-12-17T08:00:00.000Z",
    windowEnd: "2026-12-17T18:00:00.000Z",
    cardNumber: "E0:05744",
    ...overrides,
  };
}

function memoryStore(seed?: KantechVisitInput): KantechStore & { records: StoredKantechOperation[] } {
  const records: StoredKantechOperation[] = [];
  const current = seed ?? visit();
  return {
    records,
    async findVisit(organizationId, visitId) {
      if (organizationId !== current.organizationId || visitId !== current.visitId) {
        return null;
      }
      return current;
    },
    async listOperations() {
      return records;
    },
    async append(_organizationId, _visitId, record) {
      records.push(record);
    },
  };
}

describe("Kantech simulation", () => {
  it("simulates provisioning after an eligible check-in", async () => {
    const store = memoryStore();
    const result = await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "PROVISION_ACCESS",
      now: NOW,
      correlationId: "corr-1",
      store,
    });

    assert.equal(result.ok, true);
    assert.equal(result.duplicate, false);
    assert.equal(result.message, KANTECH_PROVISION_MESSAGE);
    assert.deepEqual(result.response, {
      mode: "SIMULATED",
      operation: "PROVISION_ACCESS",
      status: "SIMULATED_SUCCESS",
      physicalAccessGranted: false,
      physicalAccessRevoked: false,
      correlationId: "corr-1",
      message: KANTECH_PROVISION_MESSAGE,
    });
    assert.equal(store.records.length, 1);
    assert.equal(assessKantechVisit(visit(), store.records, NOW).state, "simulated_active");
  });

  it("blocks provisioning before check-in", () => {
    const assessment = assessKantechVisit(
      visit({ status: "APPROVED", checkedIn: false }),
      [],
      NOW,
    );
    assert.equal(assessment.state, "blocked");
    assert.equal(assessment.canProvision, false);
    assert.match(assessment.detail, /has not completed check-in/);
  });

  it("blocks provisioning when the required card is missing", () => {
    const assessment = assessKantechVisit(visit({ cardNumber: null }), [], NOW);
    assert.equal(assessment.state, "blocked");
    assert.equal(assessment.detail, KANTECH_CARD_MESSAGE);
    assert.equal(assessment.canProvision, false);
  });

  it("uses only the approved areas and does not invent extras", () => {
    assert.deepEqual(approvedAreasForSimulation([" Data Hall A ", "", "Data Hall A", "Office"]), [
      "Data Hall A",
      "Office",
    ]);
    const missing = assessKantechVisit(visit({ areas: ["  "] }), [], NOW);
    assert.match(missing.detail, /Approved access areas are not recorded/);
    const kept = assessKantechVisit(visit(), [], NOW);
    assert.deepEqual(kept.areas, ["Data Hall A"]);
  });

  it("blocks provisioning after the approved window", () => {
    const assessment = assessKantechVisit(
      visit({ windowEnd: "2026-12-17T09:00:00.000Z" }),
      [],
      NOW,
    );
    assert.equal(assessment.state, "expired");
    assert.equal(assessment.canProvision, false);
    assert.match(assessment.detail, /access window has expired/);
  });

  it("does not create a second provisioning record", async () => {
    const store = memoryStore();
    await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "PROVISION_ACCESS",
      now: NOW,
      correlationId: "corr-1",
      store,
    });
    const second = await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "PROVISION_ACCESS",
      now: NOW,
      correlationId: "corr-2",
      store,
    });
    assert.equal(second.duplicate, true);
    assert.equal(second.response?.correlationId, "corr-1");
    assert.equal(store.records.length, 1);
  });

  it("simulates revocation after checkout", async () => {
    const current = visit({ status: "CHECKED_OUT", checkedIn: false, checkedOut: true });
    const store = memoryStore(current);
    store.records.push({
      operation: "PROVISION_ACCESS",
      status: "SIMULATED_SUCCESS",
      correlationId: "corr-1",
      createdAt: NOW.toISOString(),
      message: KANTECH_PROVISION_MESSAGE,
      idempotencyKey: "kantech:PROVISION_ACCESS:visit-1",
    });
    const result = await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "REVOKE_ACCESS",
      now: NOW,
      correlationId: "corr-9",
      store,
    });
    assert.equal(result.ok, true);
    assert.equal(result.message, KANTECH_REVOKE_MESSAGE);
    assert.equal(result.response?.physicalAccessRevoked, false);
    assert.equal(result.response?.status, "SIMULATED_SUCCESS");
    assert.equal(assessKantechVisit(current, store.records, NOW).state, "simulated_revoked");
  });

  it("blocks revocation before checkout", async () => {
    const store = memoryStore();
    store.records.push({
      operation: "PROVISION_ACCESS",
      status: "SIMULATED_SUCCESS",
      correlationId: "corr-1",
      createdAt: NOW.toISOString(),
      message: KANTECH_PROVISION_MESSAGE,
      idempotencyKey: "kantech:PROVISION_ACCESS:visit-1",
    });
    const result = await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "REVOKE_ACCESS",
      now: NOW,
      correlationId: "corr-9",
      store,
    });
    assert.equal(result.ok, false);
    assert.match(result.message, /has not completed checkout/);
    assert.equal(store.records.length, 1);
  });

  it("does not create a second revocation record", async () => {
    const current = visit({ status: "CHECKED_OUT", checkedIn: false, checkedOut: true });
    const store = memoryStore(current);
    store.records.push({
      operation: "PROVISION_ACCESS",
      status: "SIMULATED_SUCCESS",
      correlationId: "corr-1",
      createdAt: NOW.toISOString(),
      message: KANTECH_PROVISION_MESSAGE,
      idempotencyKey: "kantech:PROVISION_ACCESS:visit-1",
    });
    await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "REVOKE_ACCESS",
      now: NOW,
      correlationId: "corr-9",
      store,
    });
    const second = await applyKantechSimulation({
      organizationId: "org-a",
      visitId: "visit-1",
      operation: "REVOKE_ACCESS",
      now: NOW,
      correlationId: "corr-10",
      store,
    });
    assert.equal(second.duplicate, true);
    assert.equal(second.response?.correlationId, "corr-9");
    assert.equal(store.records.filter((record) => record.operation === "REVOKE_ACCESS").length, 1);
  });

  it("does not reveal or update a visit from another organization", async () => {
    const store = memoryStore();
    const result = await applyKantechSimulation({
      organizationId: "org-b",
      visitId: "visit-1",
      operation: "PROVISION_ACCESS",
      now: NOW,
      correlationId: "corr-x",
      store,
    });
    assert.equal(result.ok, false);
    assert.match(result.message, /not found in this workspace/);
    assert.equal(store.records.length, 0);
  });

  it("does not call Kantech or mutate visit and card records", () => {
    const simulation = readFileSync(new URL("./kantech-simulation.ts", import.meta.url), "utf8");
    const service = readFileSync(new URL("./kantech-simulation.service.ts", import.meta.url), "utf8");
    const combined = `${simulation}\n${service}`;
    assert.equal(/fetch\s*\(/.test(combined), false);
    assert.equal(/https?:\/\//.test(combined), false);
    assert.equal(/visit\.update|accessCard\.update|odooSync|biostar/i.test(combined), false);
    assert.match(service, /visitEvent\.create/);
  });
});
