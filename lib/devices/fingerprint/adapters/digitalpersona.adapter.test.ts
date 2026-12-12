import assert from "node:assert/strict";
import test from "node:test";

import { createDigitalPersonaFingerprintAdapter } from "@/lib/devices/fingerprint/adapters/digitalpersona.adapter";

test("reports ConfigManagerErrorCode 28 as driver_missing without faking readiness", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: true,
    windowsDriverOk: false,
    driverInstalled: false,
    wbfOnly: false,
    configManagerErrorCode: 28,
    agentAvailable: false,
    webSdkLoaded: false,
    readerModel: "DigitalPersona 4500",
  });
  const status = await adapter.getStatus();
  assert.equal(status.availability, "driver_missing");
  assert.match(status.message, /ConfigManagerErrorCode 28/);
  assert.equal(status.details?.readiness, "driver_missing");

  const enroll = await adapter.enroll({
    visitorId: "v1",
    visitId: null,
    consentConfirmed: true,
  });
  assert.equal(enroll.ok, false);
  assert.equal(enroll.code, "driver_missing");
});

test("WBF working properly is NOT reported as Code 28", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: true,
    windowsDriverOk: true,
    driverInstalled: true,
    wbfOnly: true,
    configManagerErrorCode: 0,
    agentAvailable: false,
    agentInstalled: false,
    webSdkLoaded: false,
    readerModel: "U.are.U 4500 Fingerprint Reader (WBF)",
    hostKind: "local-windows",
  });
  const status = await adapter.getStatus();
  assert.equal(status.availability, "agent_missing");
  assert.equal(status.details?.readiness, "driver_ok_sdk_unavailable");
  assert.doesNotMatch(status.message, /ConfigManagerErrorCode 28/);
  assert.match(status.message, /WBF/i);
  assert.match(status.message, /Lite Client|Workstation/i);
});

test("refuses enrollment when only the reader is present", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: true,
    windowsDriverOk: true,
    driverInstalled: true,
    agentAvailable: false,
    webSdkLoaded: false,
  });
  const status = await adapter.getStatus();
  assert.equal(status.availability, "agent_missing");
  const capture = await adapter.capture();
  assert.equal(capture.ok, false);
});

test("non-windows host does not claim Code 28", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: false,
    hostKind: "non-windows",
    executionBoundary: "Not Windows",
  });
  const status = await adapter.getStatus();
  assert.equal(status.details?.readiness, "unknown_host");
  assert.doesNotMatch(status.message, /ConfigManagerErrorCode 28/);
});
