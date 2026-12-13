import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { BioStarLinkRecord } from "./biostar-dto";
import {
  BIOSTAR_SYNC_FRESHNESS_MS,
  canSkipBioStarUserWrite,
} from "./biostar-sync-policy";

describe("BioStar sync skip policy", () => {
  const baseLink: BioStarLinkRecord = {
    visitorId: "v1",
    biostarUserId: "910465027",
    loginId: "e_910465027",
    lastVisitId: "visit-1",
    lastSyncedAt: new Date().toISOString(),
    lastError: null,
    accessStatus: "user_synced",
    lastSyncedWindowStart: "2026-12-13T08:00:00.000Z",
    lastSyncedWindowEnd: "2026-12-13T18:00:00.000Z",
    lastSyncedName: "Dev Leumas",
  };

  it("skips when mapping, visit, and window are unchanged and fresh", () => {
    assert.equal(
      canSkipBioStarUserWrite({
        link: baseLink,
        visitId: "visit-1",
        windowStart: "2026-12-13T08:00:00.000Z",
        windowEnd: "2026-12-13T18:00:00.000Z",
        name: "Dev Leumas",
        nowMs: Date.now(),
      }).skip,
      true,
    );
  });

  it("does not skip when the visit window changed", () => {
    assert.equal(
      canSkipBioStarUserWrite({
        link: baseLink,
        visitId: "visit-1",
        windowStart: "2026-12-13T08:00:00.000Z",
        windowEnd: "2026-12-13T20:00:00.000Z",
        name: "Dev Leumas",
        nowMs: Date.now(),
      }).skip,
      false,
    );
  });

  it("does not skip a stale mapping", () => {
    assert.equal(
      canSkipBioStarUserWrite({
        link: {
          ...baseLink,
          lastSyncedAt: new Date(Date.now() - BIOSTAR_SYNC_FRESHNESS_MS - 1).toISOString(),
        },
        visitId: "visit-1",
        windowStart: "2026-12-13T08:00:00.000Z",
        windowEnd: "2026-12-13T18:00:00.000Z",
        name: "Dev Leumas",
        nowMs: Date.now(),
      }).skip,
      false,
    );
  });

  it("does not skip when the visit id changed", () => {
    assert.equal(
      canSkipBioStarUserWrite({
        link: baseLink,
        visitId: "visit-2",
        windowStart: "2026-12-13T08:00:00.000Z",
        windowEnd: "2026-12-13T18:00:00.000Z",
        name: "Dev Leumas",
        nowMs: Date.now(),
      }).skip,
      false,
    );
  });
});
