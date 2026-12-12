/**
 * Shared device-integration types. Manufacturer details stay in adapters.
 */

export type DeviceConnectionMethod =
  | "usb-hid-keyboard"
  | "browser-camera"
  | "usb-sdk-agent"
  | "unknown";

export type DeviceAvailability =
  | "available"
  | "unavailable"
  | "disconnected"
  | "unsupported"
  | "driver_missing"
  | "agent_missing"
  | "sdk_missing"
  | "error";

export type DeviceHealthState =
  | "unknown"
  | "ready"
  | "degraded"
  | "error"
  | "disabled";

export interface DeviceSelectionConfig {
  deviceType: "qr_scanner" | "fingerprint_reader";
  provider: string;
  model: string | null;
  connectionMethod: DeviceConnectionMethod;
  enabled: boolean;
}

export interface DeviceRuntimeStatus {
  deviceType: "qr_scanner" | "fingerprint_reader";
  provider: string;
  model: string | null;
  connectionMethod: DeviceConnectionMethod;
  enabled: boolean;
  availability: DeviceAvailability;
  health: DeviceHealthState;
  message: string;
  lastSuccessAt: string | null;
  lastError: string | null;
  details?: Record<string, string | number | boolean | null>;
}

/** Normalized QR scan result shared by all QR adapters. */
export interface NormalizedQrScan {
  rawPayload: string;
  token: string;
  capturedAt: string;
  source: "keyboard-wedge" | "browser-camera";
  provider: string;
}

export type FingerprintOperationCode =
  | "ok"
  | "reader_disconnected"
  | "unsupported_reader"
  | "sdk_unavailable"
  | "agent_unavailable"
  | "driver_missing"
  | "capture_timeout"
  | "poor_quality"
  | "enrollment_missing"
  | "verification_mismatch"
  | "consent_required"
  | "unauthorized"
  | "cancelled"
  | "error";

export interface FingerprintCaptureResult {
  ok: boolean;
  code: FingerprintOperationCode;
  message: string;
  /** Opaque provider sample reference — never a raw image for app storage. */
  sampleRef?: string;
  quality?: number;
  provider: string;
}

export interface FingerprintEnrollResult {
  ok: boolean;
  code: FingerprintOperationCode;
  message: string;
  /** Provider enrollment reference only — never raw biometric samples. */
  enrollmentRef?: string;
  provider: string;
  quality?: number;
}

export interface FingerprintVerifyResult {
  ok: boolean;
  code: FingerprintOperationCode;
  message: string;
  matched: boolean;
  provider: string;
  score?: number;
}

export interface BiometricEnrollmentRecord {
  visitorId: string;
  provider: string;
  /** Opaque enrollment / template reference from the provider. */
  enrollmentRef: string;
  status: "enrolled" | "revoked";
  consentAt: string;
  enrolledAt: string;
  visitId: string | null;
  quality: number | null;
}
