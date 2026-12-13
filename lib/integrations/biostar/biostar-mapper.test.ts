import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  biostarLoginIdForVisitor,
  biostarUserIdForVisitor,
  cardNumbersMatch,
  formatBioStarDateTime,
  mapAccessCardNumberForBioStar,
  mapVisitorToBioStarCreate,
} from "./biostar-mapper";

describe("biostar-mapper", () => {
  it("builds a stable short login id without sensitive fields", () => {
    const visitorId = "clxyz123abc";
    const loginId = biostarLoginIdForVisitor(visitorId);
    assert.match(loginId, /^e_\d+$/);
    assert.ok(loginId.length <= 32);
    assert.equal(loginId, biostarLoginIdForVisitor(visitorId));
  });

  it("builds a deterministic numeric-ish user id", () => {
    const a = biostarUserIdForVisitor("visitor-a");
    const b = biostarUserIdForVisitor("visitor-a");
    const c = biostarUserIdForVisitor("visitor-b");
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.match(a, /^9\d+$/);
  });

  it("maps visitor + visit window without email phone or biometrics", () => {
    const start = new Date("2026-12-13T08:00:00.000Z");
    const end = new Date("2026-12-13T17:00:00.000Z");
    const payload = mapVisitorToBioStarCreate({
      visitorId: "clvisitor1",
      firstName: "Ada",
      lastName: "Okafor",
      windowStart: start,
      windowEnd: end,
      scheduledAt: null,
      userGroupId: 1,
    });

    assert.equal(payload.name, "Ada Okafor");
    assert.equal(payload.loginId, biostarLoginIdForVisitor("clvisitor1"));
    assert.ok(payload.loginId.length <= 32);
    assert.equal(payload.startDatetime, formatBioStarDateTime(start));
    assert.equal(payload.expiryDatetime, formatBioStarDateTime(end));
    assert.equal(payload.userGroupId, 1);
    assert.equal(payload.disabled, false);
    assert.ok(!("email" in payload));
    assert.ok(!("phone" in payload));
    assert.ok(!("fingerprint_templates" in payload));
  });

  it("maps Entriss card numbers for BioStar CSN without inventing values", () => {
    const mapped = mapAccessCardNumberForBioStar("E0:05744");
    assert.equal(mapped.displayCardId, "E0:05744");
    assert.equal(mapped.cardId, "005744");
    assert.equal(cardNumbersMatch("E0:05744", "005744"), true);
  });
});
