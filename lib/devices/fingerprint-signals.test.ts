import assert from "node:assert/strict";
import test from "node:test";

import { signalsFromProbe } from "@/lib/devices/fingerprint-signals";
import type { WindowsDeviceProbeResult } from "@/lib/devices/windows-probe";

function probe(fp: Partial<WindowsDeviceProbeResult["fingerprint"]>): WindowsDeviceProbeResult {
  return {
    platform: "win32",
    probedAt: new Date().toISOString(),
    executionBoundary: "local windows",
    hostKind: "local-windows",
    qr: {
      present: false,
      status: null,
      name: null,
      instanceId: null,
      className: null,
      notes: "",
    },
    fingerprint: {
      present: true,
      status: "OK",
      name: "U.are.U 4500 Fingerprint Reader (WBF)",
      instanceId: "USB\\VID_05BA&PID_000A\\x",
      configManagerErrorCode: 0,
      windowsDriverOk: true,
      driverInstalled: true,
      wbfOnly: true,
      agentInstalled: false,
      agentRunning: false,
      webSdkPathPresent: false,
      instanceCount: 1,
      notes: "WBF only",
      ...fp,
    },
  };
}

test("WBF-only does not map to driverInstalled false", () => {
  const signals = signalsFromProbe(probe({}));
  assert.equal(signals.windowsDriverOk, true);
  assert.equal(signals.driverInstalled, true);
  assert.equal(signals.wbfOnly, true);
  assert.equal(signals.agentAvailable, false);
  assert.equal(signals.configManagerErrorCode, 0);
});

test("Code 28 maps windowsDriverOk false", () => {
  const signals = signalsFromProbe(
    probe({
      windowsDriverOk: false,
      driverInstalled: false,
      wbfOnly: false,
      configManagerErrorCode: 28,
      status: "Error",
      notes: "Code 28",
    }),
  );
  assert.equal(signals.windowsDriverOk, false);
  assert.equal(signals.configManagerErrorCode, 28);
});
