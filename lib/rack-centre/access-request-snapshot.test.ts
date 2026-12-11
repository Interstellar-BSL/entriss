import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  matchVisitorCheckIns,
  readStoredAccessRequestSnapshot,
} from "./access-request-snapshot";

const snapshot = {
  state: "approved",
  purposeOfAccess: "Replace a failed power supply",
  description: "Quarterly rack maintenance",
  requestedBy: { id: "88", name: "Ada Okafor" },
  approvedBy: null,
  visitors: [
    {
      name: "Tunde Bello",
      email: null,
      checkInStatus: "checked_in",
    },
    {
      name: "Ada Lovelace",
      email: "ada@example.com",
      checkInStatus: null,
    },
  ],
};

describe("readStoredAccessRequestSnapshot", () => {
  it("reads purpose, people, and automatic approval from the stored snapshot", () => {
    const read = readStoredAccessRequestSnapshot(snapshot);
    assert.equal(read?.purpose, "Replace a failed power supply");
    assert.equal(read?.requestedBy, "Ada Okafor");
    assert.equal(read?.approvedBy, null);
    assert.equal(read?.approvedAutomatically, true);
    assert.equal(read?.visitors[0]?.checkInStatus, "checked_in");
    assert.equal(read?.visitors[1]?.checkInStatus, null);
  });

  it("returns null for a missing snapshot", () => {
    assert.equal(readStoredAccessRequestSnapshot(null), null);
  });
});

describe("matchVisitorCheckIns", () => {
  it("matches by email first and treats a known empty status as not arrived", () => {
    const read = readStoredAccessRequestSnapshot(snapshot);
    const matched = matchVisitorCheckIns(
      [
        { name: "Someone Else", email: "ada@example.com" },
        { name: "Tunde Bello", email: null },
        { name: "Missing Person", email: null },
      ],
      read,
    );

    assert.equal(matched[0]?.checkInKnown, true);
    assert.equal(matched[0]?.checkInStatus, null);
    assert.equal(matched[1]?.checkInStatus, "checked_in");
    assert.equal(matched[2]?.checkInKnown, false);
  });
});
