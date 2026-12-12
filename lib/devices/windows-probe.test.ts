import assert from "node:assert/strict";
import test from "node:test";

import { pickPreferredFingerprintInstance } from "@/lib/devices/windows-probe";

test("prefers a healthy PnP instance over a Code 28 sibling", () => {
  const preferred = pickPreferredFingerprintInstance([
    {
      Name: "U.are.U 4500 Fingerprint Reader",
      Status: "Error",
      Code: 28,
      Id: "USB\\VID_05BA&PID_000A\\failed",
    },
    {
      Name: "U.are.U 4500 Fingerprint Reader (WBF)",
      Status: "OK",
      Code: 0,
      Id: "USB\\VID_05BA&PID_000A\\ok",
      Class: "Biometric",
    },
  ]);
  assert.equal(preferred?.Code, 0);
  assert.equal(preferred?.Status, "OK");
  assert.match(preferred?.Name ?? "", /WBF/);
});

test("falls back to first row when none are healthy", () => {
  const preferred = pickPreferredFingerprintInstance([
    { Name: "U.are.U 4500", Status: "Error", Code: 28, Id: "a" },
  ]);
  assert.equal(preferred?.Code, 28);
});
