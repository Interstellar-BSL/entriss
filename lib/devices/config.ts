import type { DeviceConnectionMethod, DeviceSelectionConfig } from "@/lib/devices/types";

export const DEVICE_QR_CONNECTION_KEY = "device-qr";
export const DEVICE_FP_CONNECTION_KEY = "device-fingerprint";

export const DEFAULT_QR_PROVIDER = "keyboard-wedge";
export const DEFAULT_FP_PROVIDER = "hid-digitalpersona";

export type OrgDeviceSettingsBlob = {
  devices?: {
    qr?: Partial<DeviceSelectionConfig> & { provider?: string };
    fingerprint?: Partial<DeviceSelectionConfig> & { provider?: string };
  };
  biometricEnrollments?: Record<
    string,
    {
      visitorId: string;
      provider: string;
      enrollmentRef: string;
      status: "enrolled" | "revoked";
      consentAt: string;
      enrolledAt: string;
      visitId: string | null;
      quality: number | null;
    }
  >;
  /** HID capture events only — never samples/templates; not enrollment. */
  fingerprintCaptureEvents?: Record<
    string,
    {
      visitorId: string;
      visitId: string;
      provider: string;
      outcome: "captured" | "failed";
      consentAt: string;
      capturedAt: string;
      discardedPayloadLength: number | null;
      sampleRef: string | null;
      failureCode: string | null;
      biostarUserId: string | null;
      biostarSyncStatus:
        | "pending"
        | "synchronized"
        | "failed"
        | "not_connected"
        | "not_required";
      biostarSyncedAt: string | null;
    }
  >;
};

function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

function asConnectionMethod(value: unknown, fallback: DeviceConnectionMethod): DeviceConnectionMethod {
  if (
    value === "usb-hid-keyboard" ||
    value === "browser-camera" ||
    value === "usb-sdk-agent" ||
    value === "unknown"
  ) {
    return value;
  }
  return fallback;
}

export function resolveQrDeviceConfig(
  orgSettings: unknown,
): DeviceSelectionConfig {
  const blob = asBlob(orgSettings);
  const fromOrg = blob.devices?.qr;
  const provider =
    fromOrg?.provider ||
    readEnv("DEVICE_QR_PROVIDER") ||
    DEFAULT_QR_PROVIDER;
  const enabled =
    typeof fromOrg?.enabled === "boolean"
      ? fromOrg.enabled
      : readEnv("DEVICE_QR_ENABLED") !== "false";

  return {
    deviceType: "qr_scanner",
    provider,
    model: fromOrg?.model ?? readEnv("DEVICE_QR_MODEL") ?? null,
    connectionMethod: asConnectionMethod(
      fromOrg?.connectionMethod ?? readEnv("DEVICE_QR_CONNECTION"),
      provider === "browser-camera" ? "browser-camera" : "usb-hid-keyboard",
    ),
    enabled,
  };
}

export function resolveFingerprintDeviceConfig(
  orgSettings: unknown,
): DeviceSelectionConfig {
  const blob = asBlob(orgSettings);
  const fromOrg = blob.devices?.fingerprint;
  const provider =
    fromOrg?.provider ||
    readEnv("DEVICE_FP_PROVIDER") ||
    DEFAULT_FP_PROVIDER;
  const enabled =
    typeof fromOrg?.enabled === "boolean"
      ? fromOrg.enabled
      : readEnv("DEVICE_FP_ENABLED") !== "false";

  return {
    deviceType: "fingerprint_reader",
    provider,
    model: fromOrg?.model ?? readEnv("DEVICE_FP_MODEL") ?? "DigitalPersona 4500",
    connectionMethod: asConnectionMethod(
      fromOrg?.connectionMethod ?? readEnv("DEVICE_FP_CONNECTION"),
      "usb-sdk-agent",
    ),
    enabled,
  };
}

export function asBlob(orgSettings: unknown): OrgDeviceSettingsBlob {
  if (!orgSettings || typeof orgSettings !== "object" || Array.isArray(orgSettings)) {
    return {};
  }
  return orgSettings as OrgDeviceSettingsBlob;
}
