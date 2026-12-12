import assert from "node:assert/strict";
import test from "node:test";

import { formatKioskSiteLabel } from "./kiosk-site-label";

test("uses the configured branch name and code", () => {
  assert.equal(
    formatKioskSiteLabel([
      { name: "Lagos", code: "LGS1", isActive: true },
    ]),
    "Lagos — LGS1",
  );
});

test("omits a missing code instead of inventing one", () => {
  assert.equal(
    formatKioskSiteLabel([{ name: "Lagos", code: null, isActive: true }]),
    "Lagos",
  );
});

test("joins every active location", () => {
  assert.equal(
    formatKioskSiteLabel([
      { name: "Lagos", code: "LGS1", isActive: true },
      { name: "Abuja", code: "ABJ1", isActive: true },
      { name: "Closed", code: "OLD", isActive: false },
    ]),
    "Lagos — LGS1 · Abuja — ABJ1",
  );
});

test("says the location is not configured when none are active", () => {
  assert.equal(
    formatKioskSiteLabel([{ name: "Lagos", code: "LGS1", isActive: false }]),
    "Location not configured",
  );
  assert.equal(formatKioskSiteLabel([]), "Location not configured");
});
