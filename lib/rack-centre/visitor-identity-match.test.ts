import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assessIdentityMatch,
  namesMatch,
  normalizePersonName,
  personDisplayName,
} from "./visitor-identity-match";

describe("visitor identity match", () => {
  it("treats the same person as a reliable match", () => {
    assert.equal(namesMatch("Bello Yahaya", "bello  yahaya"), true);
    assert.equal(normalizePersonName("  Ada   Lovelace "), "ada lovelace");
    assert.equal(personDisplayName("Ada", "Lovelace"), "Ada Lovelace");
    assert.equal(
      assessIdentityMatch({
        enteredName: "Samuel Adebanji",
        existing: { firstName: "Samuel", lastName: "Adebanji" },
        matchedBy: "email",
      }).outcome,
      "same_person",
    );
  });

  it("flags same email with a different name as a conflict", () => {
    const result = assessIdentityMatch({
      enteredName: "Bello Yahaya",
      existing: { firstName: "Samuel", lastName: "Adebanji" },
      matchedBy: "email",
    });
    assert.equal(result.outcome, "name_conflict");
    assert.equal(result.existingName, "Samuel Adebanji");
    assert.equal(result.enteredName, "Bello Yahaya");
  });

  it("flags same phone with a different person as a conflict", () => {
    const result = assessIdentityMatch({
      enteredName: "Nneka Eze",
      existing: { firstName: "Amara", lastName: "Okafor" },
      matchedBy: "phone",
    });
    assert.equal(result.outcome, "name_conflict");
    assert.equal(result.channel, "phone");
  });

  it("reports no match when nobody exists", () => {
    assert.equal(
      assessIdentityMatch({
        enteredName: "Ada Lovelace",
        existing: null,
        matchedBy: "none",
      }).outcome,
      "no_match",
    );
  });
});
