import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isBioStarSuccessCode,
  parseBioStarUser,
  readBioStarResponseCode,
} from "./biostar-validate";

describe("biostar-validate", () => {
  it("treats BioStar code 1003 and 0 as success", () => {
    assert.equal(isBioStarSuccessCode("1003"), true);
    assert.equal(isBioStarSuccessCode("0"), true);
    assert.equal(isBioStarSuccessCode("101"), false);
  });

  it("reads response codes from BioStar envelopes", () => {
    assert.equal(
      readBioStarResponseCode({ Response: { code: "1003", message: "Success" } }),
      "1003",
    );
  });

  it("parses a user payload", () => {
    const user = parseBioStarUser({
      User: {
        user_id: "900000001",
        name: "Ada Okafor",
        login_id: "entriss_clvisitor1",
        disabled: "false",
        start_datetime: "2026-12-13T08:00:00.00Z",
        expiry_datetime: "2026-12-13T17:00:00.00Z",
      },
    });
    assert.deepEqual(user, {
      userId: "900000001",
      name: "Ada Okafor",
      loginId: "entriss_clvisitor1",
      disabled: false,
      startDatetime: "2026-12-13T08:00:00.00Z",
      expiryDatetime: "2026-12-13T17:00:00.00Z",
      cards: [],
      fingerprintTemplateCount: 0,
    });
  });
});
