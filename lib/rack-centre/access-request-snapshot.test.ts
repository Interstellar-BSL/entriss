import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  matchVisitorCheckIns,
  readRackCentreVisitPurpose,
  readStoredAccessRequestSnapshot,
} from "./access-request-snapshot";

const snapshot = {
  state: "approved",
  purposeOfAccess: "Replace a failed power supply",
  description: "Quarterly rack maintenance",
  requestedBy: { id: "88", name: "Ada Okafor" },
  approvedBy: null,
  areasAccessed: ["Data Hall B", "Level 2"],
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
    assert.equal(read?.description, "Quarterly rack maintenance");
    assert.deepEqual(read?.areasAccessed, ["Data Hall B", "Level 2"]);
  });

  it("returns null for a missing snapshot", () => {
    assert.equal(readStoredAccessRequestSnapshot(null), null);
  });
});

describe("readRackCentreVisitPurpose", () => {
  it("prefers purpose of access, then reason, then description", () => {
    assert.equal(
      readRackCentreVisitPurpose({
        purposeOfAccess: "Replace a failed power supply",
        reasonForVisit: "Maintenance",
        description: "Quarterly rack maintenance",
      }),
      "Replace a failed power supply",
    );
    assert.equal(
      readRackCentreVisitPurpose({
        purposeOfAccess: "  ",
        reason_for_visit: "Collect a replacement part",
        description: "Spare collection",
      }),
      "Collect a replacement part",
    );
    assert.equal(
      readRackCentreVisitPurpose({ description: "Site survey" }),
      "Site survey",
    );
  });

  it("does not treat a missing purpose as the generated visit label", () => {
    assert.equal(
      readRackCentreVisitPurpose({ organization: "Rack Centre Ltd", reference: "REQ0000058014" }),
      "Purpose not specified",
    );
    assert.equal(readRackCentreVisitPurpose(null), "Purpose not specified");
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
