import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PERMISSIONS } from "./permissions";
import { canAccessPath, filterNavItemsForPermissions } from "./navigation";
import { visibleRackCentreNav } from "@/lib/rack-centre/navigation";

const security = [
  PERMISSIONS.VISITOR_READ,
  PERMISSIONS.VISIT_CHECK_IN,
  PERMISSIONS.VISIT_CHECK_OUT,
  PERMISSIONS.VISIT_FORCE_CHECKIN,
  PERMISSIONS.VISIT_FORCE_CHECKOUT,
];

const hseManager = [
  PERMISSIONS.VISITOR_READ,
  PERMISSIONS.ACCESS_REQUEST_READ,
  PERMISSIONS.AUDIT_READ,
];

const admin = [
  PERMISSIONS.VISITOR_READ,
  PERMISSIONS.USER_MANAGE,
  PERMISSIONS.BRANCH_MANAGE,
  PERMISSIONS.AUDIT_READ,
  PERMISSIONS.ACCESS_REQUEST_READ,
  PERMISSIONS.INTEGRATION_READ,
];

describe("P11 role route access", () => {
  it("lets Guard House open kiosk and blocks admin settings", () => {
    assert.equal(canAccessPath("/kiosk", security), true);
    assert.equal(canAccessPath("/reception", security), true);
    assert.equal(canAccessPath("/dashboard/settings", security), false);
    assert.equal(canAccessPath("/settings", security), false);
    assert.equal(canAccessPath("/audit", security), false);
    const nav = visibleRackCentreNav(security);
    const labels = nav.flatMap((group) => group.items.map((item) => item.label));
    assert.equal(labels.includes("Self Check-In"), true);
    assert.equal(labels.includes("Settings"), false);
  });

  it("lets HSE Manager open HSE and audit, not settings", () => {
    assert.equal(canAccessPath("/hse", hseManager), true);
    assert.equal(canAccessPath("/audit", hseManager), true);
    assert.equal(canAccessPath("/dashboard/settings", hseManager), false);
    assert.equal(canAccessPath("/kiosk", hseManager), false);
  });

  it("lets Command Centre / admin open settings", () => {
    assert.equal(canAccessPath("/dashboard/settings", admin), true);
    assert.equal(
      filterNavItemsForPermissions(admin).some((item) => item.href === "/dashboard/settings"),
      true,
    );
  });
});
