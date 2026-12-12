import { apiFetch } from "@/lib/api/client";
import type { DeviceRuntimeStatus } from "@/lib/devices/types";
import type { WindowsDeviceProbeResult } from "@/lib/devices/windows-probe";

export type DeviceIntegrationStatusResponse = {
  organizationId: string;
  probe: WindowsDeviceProbeResult;
  qr: DeviceRuntimeStatus;
  fingerprint: DeviceRuntimeStatus;
  supported: {
    qrProviders: string[];
    fingerprintProviders: string[];
  };
  replacement: {
    qr: string;
    fingerprint: string;
  };
};

export function getDeviceIntegrationStatus() {
  return apiFetch<DeviceIntegrationStatusResponse>("/api/v1/devices/status");
}

export function enrollFingerprint(input: {
  visitorId: string;
  visitId?: string | null;
  consentConfirmed: boolean;
}) {
  return apiFetch<{
    result: {
      ok: boolean;
      code: string;
      message: string;
      enrollmentRef?: string;
      provider: string;
    };
    enrollment: unknown;
  }>("/api/v1/devices/fingerprint/enroll", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function verifyFingerprint(input: {
  visitorId: string;
  visitId?: string | null;
}) {
  return apiFetch<{
    result: {
      ok: boolean;
      code: string;
      message: string;
      matched: boolean;
      provider: string;
    };
  }>("/api/v1/devices/fingerprint/verify", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
