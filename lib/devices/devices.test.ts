import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_FP_PROVIDER,
  DEFAULT_QR_PROVIDER,
  resolveFingerprintDeviceConfig,
  resolveQrDeviceConfig,
} from "@/lib/devices/config";
import { enrollmentLabel } from "@/lib/devices/enrollment-label";
import { createDigitalPersonaFingerprintAdapter } from "@/lib/devices/fingerprint/adapters/digitalpersona.adapter";
import {
  createFingerprintAdapter,
  isFingerprintProviderSupported,
  listFingerprintProviderIds,
} from "@/lib/devices/fingerprint/registry";
import { normalizeQrPayload, validateQrPayloadShape } from "@/lib/devices/qr/normalize";
import {
  createQrAdapter,
  isQrProviderSupported,
  listQrProviderIds,
} from "@/lib/devices/qr/registry";

test("QR registry exposes keyboard-wedge and browser-camera only", () => {
  assert.deepEqual(listQrProviderIds().sort(), ["browser-camera", "keyboard-wedge"]);
  assert.equal(isQrProviderSupported("keyboard-wedge"), true);
  assert.equal(isQrProviderSupported("cecon"), false);
  assert.throws(() => createQrAdapter("cecon"));
});

test("fingerprint registry exposes DigitalPersona and rejects unknown vendors", () => {
  assert.deepEqual(listFingerprintProviderIds(), ["hid-digitalpersona"]);
  assert.equal(isFingerprintProviderSupported("hid-digitalpersona"), true);
  assert.equal(isFingerprintProviderSupported("suprema-biostar"), false);
  assert.throws(() => createFingerprintAdapter("suprema-biostar"));
});

test("QR adapters normalize to the same scan contract", () => {
  const wedge = createQrAdapter("keyboard-wedge");
  const camera = createQrAdapter("browser-camera");
  const a = wedge.handleScan("  entriss.v1.token.sig  ");
  const b = camera.handleScan("  entriss.v1.token.sig  ");
  assert.equal(a.token, b.token);
  assert.equal(a.source, "keyboard-wedge");
  assert.equal(b.source, "browser-camera");
  assert.equal(normalizeQrPayload("x", "browser-camera", "browser-camera").token, "x");
  assert.equal(validateQrPayloadShape("").ok, false);
});

test("device config defaults do not hardcode CECON inside lifecycle selection", () => {
  const qr = resolveQrDeviceConfig({});
  const fp = resolveFingerprintDeviceConfig({});
  assert.equal(qr.provider, DEFAULT_QR_PROVIDER);
  assert.equal(fp.provider, DEFAULT_FP_PROVIDER);
  assert.equal(qr.deviceType, "qr_scanner");
  assert.equal(fp.deviceType, "fingerprint_reader");
});

test("DigitalPersona adapter never fabricates enrollment or verification success", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: true,
    windowsDriverOk: false,
    driverInstalled: false,
    configManagerErrorCode: 28,
    agentAvailable: false,
    webSdkLoaded: false,
    readerModel: "U.are.U 4500 Fingerprint Reader",
  });
  const status = await adapter.getStatus();
  assert.equal(status.availability, "driver_missing");
  assert.equal(status.details?.templatesPortable, false);

  const enroll = await adapter.enroll({
    visitorId: "v1",
    visitId: "visit1",
    consentConfirmed: true,
  });
  assert.equal(enroll.ok, false);
  assert.equal(enroll.code, "driver_missing");

  const verify = await adapter.verify({
    visitorId: "v1",
    visitId: "visit1",
    enrollmentRef: "ref",
  });
  assert.equal(verify.ok, false);
  assert.equal(verify.matched, false);
});

test("DigitalPersona still refuses success when stack looks ready but SDK path is not confirmed", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: true,
    windowsDriverOk: true,
    driverInstalled: true,
    agentAvailable: true,
    webSdkLoaded: true,
  });
  const status = await adapter.getStatus();
  assert.equal(status.availability, "available");
  const enroll = await adapter.enroll({
    visitorId: "v1",
    visitId: null,
    consentConfirmed: true,
  });
  assert.equal(enroll.ok, false);
  assert.equal(enroll.code, "sdk_unavailable");
});

test("WBF OK is agent_missing, not driver_missing Code 28", async () => {
  const adapter = createDigitalPersonaFingerprintAdapter({
    readerPresent: true,
    windowsDriverOk: true,
    wbfOnly: true,
    configManagerErrorCode: 0,
    agentAvailable: false,
    readerModel: "U.are.U 4500 Fingerprint Reader (WBF)",
  });
  const status = await adapter.getStatus();
  assert.equal(status.availability, "agent_missing");
  assert.doesNotMatch(status.message, /ConfigManagerErrorCode 28/);
});

test("enrollment labels stay truthful", () => {
  assert.equal(enrollmentLabel(null, false), "Not available");
  assert.equal(enrollmentLabel(null, true), "Not enrolled");
  assert.equal(
    enrollmentLabel(
      {
        visitorId: "v1",
        provider: "hid-digitalpersona",
        enrollmentRef: "ref",
        status: "enrolled",
        consentAt: new Date().toISOString(),
        enrolledAt: new Date().toISOString(),
        visitId: null,
        quality: null,
      },
      false,
    ),
    "Enrolled",
  );
});
