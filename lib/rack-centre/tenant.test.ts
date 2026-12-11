import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CUSTOMER_FEATURE_FLAG_DEFINITIONS, FEATURE_FLAGS } from "@/lib/settings/feature-flags";

import {
  isRackCentreSlug,
  presentOrganizationSettings,
  rackCentreSettingsRequested,
} from "./tenant";

describe("Rack Centre tenant isolation", () => {
  it("recognises only the Rack Centre organization slug", () => {
    assert.equal(isRackCentreSlug("rack-centre"), true);
    assert.equal(isRackCentreSlug("demo"), false);
    assert.equal(isRackCentreSlug("entriss"), false);
    assert.equal(isRackCentreSlug(null), false);
  });

  it("keeps Rack Centre POC out of customer feature-flag management", () => {
    const customerKeys: string[] = CUSTOMER_FEATURE_FLAG_DEFINITIONS.map((flag) => flag.key);
    assert.equal(customerKeys.includes(FEATURE_FLAGS.RACK_CENTRE_POC), false);
  });

  it("omits Rack Centre settings and the flag for another organization", () => {
    const presented = presentOrganizationSettings(
      {
        settings: {
          qrRequired: true,
          hseRequired: true,
          identityVerificationRequired: true,
          odooOutboundMode: "LIVE",
          rackCentreFallbackBranchId: "branch-1",
          earlyArrivalGraceMinutes: 15,
        },
        config: {
          features: { RACK_CENTRE_POC: true, ENABLE_PHOTO_CAPTURE: true },
          checkIn: {
            qrRequired: true,
            hseRequired: true,
            identityVerificationRequired: true,
            fallbackBranchId: "branch-1",
            earlyArrivalGraceMinutes: 15,
          },
        },
      },
      false,
    );
    assert.equal("hseRequired" in presented.settings, false);
    assert.equal("odooOutboundMode" in presented.settings, false);
    assert.equal("rackCentreFallbackBranchId" in presented.settings, false);
    assert.equal("hseRequired" in presented.config.checkIn, false);
    assert.equal("fallbackBranchId" in presented.config.checkIn, false);
    assert.equal(presented.config.features.RACK_CENTRE_POC, undefined);
    assert.equal(presented.config.features.ENABLE_PHOTO_CAPTURE, true);
    assert.equal(presented.settings.qrRequired, true);
  });

  it("keeps Rack Centre settings for the Rack Centre organization and still hides the flag", () => {
    const presented = presentOrganizationSettings(
      {
        settings: { hseRequired: true },
        config: {
          features: { RACK_CENTRE_POC: true },
          checkIn: { hseRequired: true },
        },
      },
      true,
    );
    assert.equal(presented.settings.hseRequired, true);
    assert.equal(presented.config.checkIn.hseRequired, true);
    assert.equal(presented.config.features.RACK_CENTRE_POC, undefined);
    assert.equal(rackCentreSettingsRequested({ hseRequired: true }), true);
    assert.equal(rackCentreSettingsRequested({ qrRequired: true } as { hseRequired?: boolean }), false);
    assert.equal(rackCentreSettingsRequested(undefined), false);
  });
});
