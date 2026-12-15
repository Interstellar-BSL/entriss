import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  identityAllowsCheckIn,
  identityAllowsQr,
  identityAuditMetadata,
  identityStatusLabel,
  isNinShape,
  mapPremblyOutcome,
  verifiedNameMatchesVisitor,
  readPremblyOutcome,
} from "./identity";

describe("Prembly visitor identity matching", () => {
  const visitor = {
    firstName: "Samuel",
    lastName: "Adebanji",
  };

  it("accepts matching verified names", () => {
    assert.equal(
      verifiedNameMatchesVisitor(
        { firstName: "Samuel", lastName: "Adebanji" },
        visitor,
      ),
      true,
    );
  });

  it("rejects another person's verified identity", () => {
    assert.equal(
      verifiedNameMatchesVisitor(
        { firstName: "Bethel", lastName: "Owhono" },
        visitor,
      ),
      false,
    );
  });

  it("rejects missing identity attributes", () => {
    assert.equal(
      verifiedNameMatchesVisitor(null, visitor),
      false,
    );
  });

  it("handles case and whitespace differences", () => {
    assert.equal(
      verifiedNameMatchesVisitor(
        { firstName: " SAMUEL ", lastName: "adebanji" },
        visitor,
      ),
      true,
    );
  });
});

describe("readPremblyOutcome", () => {
  it("keeps the reference and drops the identity record", () => {
    const outcome = readPremblyOutcome({
      status: true,
      response_code: "00",
      data: {
        nin: "56182742701",
        photo: "data:image/jpeg;base64,abc",
        firstname: "GRACE",
      },
      verification: {
        status: "VERIFIED",
        reference: "8b0f6a3e-5c3d-4f0e-9a51-2f7d1c9e4b10",
      },
    });
    assert.equal(outcome.responseCode, "00");
    assert.equal(outcome.verificationStatus, "VERIFIED");
    assert.equal(outcome.reference, "8b0f6a3e-5c3d-4f0e-9a51-2f7d1c9e4b10");
    assert.equal(JSON.stringify(outcome).includes("56182742701"), false);
    assert.equal(JSON.stringify(outcome).includes("GRACE"), false);
  });
});

describe("mapPremblyOutcome", () => {
  it("maps a successful Prembly result to verified", () => {
    const result = mapPremblyOutcome({
      httpStatus: 200,
      responseCode: "00",
      verificationStatus: "VERIFIED",
      reference: "ref-1",
      transport: "completed",
    });
    assert.equal(result.status, "VERIFIED");
    assert.equal(result.reference, "ref-1");
    assert.equal(result.responseCode, "00");
  });

  it("maps a failed verification and keeps an in-progress check pending", () => {
    assert.equal(
      mapPremblyOutcome({
        httpStatus: 200,
        responseCode: "01",
        verificationStatus: "NOT-VERIFIED",
        reference: "ref-2",
        transport: "completed",
      }).status,
      "FAILED",
    );
    assert.equal(
      mapPremblyOutcome({
        httpStatus: 200,
        responseCode: null,
        verificationStatus: "PENDING",
        reference: "ref-wait",
        transport: "completed",
      }).status,
      "PENDING",
    );
  });

  it("sends timeouts, outages, and unexpected responses to manual review", () => {
    assert.equal(
      mapPremblyOutcome({
        httpStatus: 0,
        responseCode: null,
        verificationStatus: null,
        reference: null,
        transport: "timeout",
      }).status,
      "MANUAL_REVIEW",
    );
    assert.equal(
      mapPremblyOutcome({
        httpStatus: 200,
        responseCode: "02",
        verificationStatus: null,
        reference: "ref-3",
        transport: "completed",
      }).status,
      "MANUAL_REVIEW",
    );
    assert.equal(
      mapPremblyOutcome({
        httpStatus: 500,
        responseCode: null,
        verificationStatus: null,
        reference: null,
        transport: "outage",
      }).status,
      "MANUAL_REVIEW",
    );
    assert.equal(
      mapPremblyOutcome({
        httpStatus: 200,
        responseCode: "07",
        verificationStatus: null,
        reference: "ref-4",
        transport: "completed",
      }).status,
      "MANUAL_REVIEW",
    );
  });
});

describe("identity QR gate", () => {
  it("blocks a QR until verification succeeds when the setting is on", () => {
    assert.equal(identityAllowsQr({ required: true, status: "NOT_STARTED" }), false);
    assert.equal(identityAllowsQr({ required: true, status: "PENDING" }), false);
    assert.equal(identityAllowsQr({ required: true, status: "FAILED" }), false);
    assert.equal(identityAllowsQr({ required: true, status: "MANUAL_REVIEW" }), false);
    assert.equal(identityAllowsQr({ required: true, status: "VERIFIED" }), true);
  });

  it("leaves the QR available when the setting is off", () => {
    assert.equal(identityAllowsQr({ required: false, status: "NOT_STARTED" }), true);
    assert.equal(identityStatusLabel("MANUAL_REVIEW"), "Manual review");
  });
});

describe("identity check-in gate", () => {
  it("always blocks failed and manual-review outcomes", () => {
    assert.equal(identityAllowsCheckIn({ required: false, status: "FAILED" }), false);
    assert.equal(identityAllowsCheckIn({ required: false, status: "MANUAL_REVIEW" }), false);
  });

  it("requires Verified when the organization setting is on", () => {
    assert.equal(identityAllowsCheckIn({ required: true, status: "NOT_STARTED" }), false);
    assert.equal(identityAllowsCheckIn({ required: true, status: "PENDING" }), false);
    assert.equal(identityAllowsCheckIn({ required: true, status: "VERIFIED" }), true);
  });

  it("allows unfinished identity when the setting is off", () => {
    assert.equal(identityAllowsCheckIn({ required: false, status: "NOT_STARTED" }), true);
    assert.equal(identityAllowsCheckIn({ required: false, status: null }), true);
  });
});

describe("identity audit metadata", () => {
  it("keeps only the provider outcome and drops an identity number", () => {
    const metadata = identityAuditMetadata({
      status: "VERIFIED",
      reference: "ref-1",
      responseCode: "00",
    });
    assert.deepEqual(Object.keys(metadata).sort(), [
      "provider",
      "reference",
      "responseCode",
      "status",
    ]);
    assert.equal(JSON.stringify(metadata).includes("12345678901"), false);
  });
});

describe("identity number shape", () => {
  it("accepts eleven digits and nothing else", () => {
    assert.equal(isNinShape("12345678901"), true);
    assert.equal(isNinShape("1234567890"), false);
    assert.equal(isNinShape("12345678901 "), false);
    assert.equal(isNinShape("A2345678901"), false);
  });
});
