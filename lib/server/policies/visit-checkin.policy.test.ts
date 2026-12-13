import assert from "node:assert/strict";
import test from "node:test";
import { VisitStatus } from "@prisma/client";

import { PolicyError } from "@/lib/server/errors/policy.errors";
import { enforceVisitCheckInPolicy } from "@/lib/server/policies/visit-checkin.policy";

const branchOutsideHours = {
  kioskEnabled: true,
  requireApproval: false,
  allowWalkIns: true,
  autoCheckInApprovedVisitors: false,
  requireVisitorPhoto: false,
  requireVisitorDocuments: false,
  badgePrintingEnabled: false,
  qrExpiryHours: 24,
  allowedVisitStartHour: "09:00",
  allowedVisitEndHour: "17:00",
};

const approvedVisit = {
  id: "visit-1",
  status: VisitStatus.APPROVED,
  branchId: "branch-1",
  branch: { id: "branch-1", timezone: "Africa/Lagos", requiresApproval: false },
  visitor: { photoUrl: null },
  events: [],
};

test("blocks standard check-in outside branch operating hours", () => {
  assert.throws(
    () =>
      enforceVisitCheckInPolicy(approvedVisit, branchOutsideHours, {
        source: "kiosk",
        // 08:00 UTC ≈ early morning depending on TZ; pin via now + timezone
        now: new Date("2026-12-12T20:00:00.000Z"),
      }),
    (error: unknown) =>
      error instanceof PolicyError && error.policyCode === "OUTSIDE_VISIT_HOURS",
  );
});

test("skips branch operating hours for Rack Centre access-linked visits", () => {
  assert.doesNotThrow(() =>
    enforceVisitCheckInPolicy(approvedVisit, branchOutsideHours, {
      source: "kiosk",
      now: new Date("2026-12-12T20:00:00.000Z"),
      skipBranchOperatingHours: true,
    }),
  );
});

test("still blocks already checked-in visits when hours are skipped", () => {
  assert.throws(
    () =>
      enforceVisitCheckInPolicy(
        { ...approvedVisit, status: VisitStatus.CHECKED_IN },
        branchOutsideHours,
        { source: "kiosk", skipBranchOperatingHours: true },
      ),
    (error: unknown) =>
      error instanceof PolicyError && error.policyCode === "ALREADY_CHECKED_IN",
  );
});

test("requires a stored visitor photo when requireVisitorPhoto is enabled", () => {
  assert.throws(
    () =>
      enforceVisitCheckInPolicy(
        approvedVisit,
        { ...branchOutsideHours, requireVisitorPhoto: true },
        { source: "kiosk", skipBranchOperatingHours: true },
      ),
    (error: unknown) =>
      error instanceof PolicyError && error.policyCode === "PHOTO_REQUIRED",
  );
});

test("accepts a persisted visitor photo for check-in", () => {
  assert.doesNotThrow(() =>
    enforceVisitCheckInPolicy(
      {
        ...approvedVisit,
        visitor: { photoUrl: "data:image/jpeg;base64,abc123" },
      },
      { ...branchOutsideHours, requireVisitorPhoto: true },
      { source: "kiosk", skipBranchOperatingHours: true },
    ),
  );
});

test("rejects filename-only photo references", () => {
  assert.throws(
    () =>
      enforceVisitCheckInPolicy(
        {
          ...approvedVisit,
          visitor: { photoUrl: "placeholder.jpg" },
        },
        { ...branchOutsideHours, requireVisitorPhoto: true },
        { source: "kiosk", skipBranchOperatingHours: true },
      ),
    (error: unknown) =>
      error instanceof PolicyError && error.policyCode === "PHOTO_REQUIRED",
  );
});
