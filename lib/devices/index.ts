export type {
  BiometricEnrollmentRecord,
  DeviceAvailability,
  DeviceConnectionMethod,
  DeviceHealthState,
  DeviceRuntimeStatus,
  DeviceSelectionConfig,
  FingerprintCaptureResult,
  FingerprintEnrollResult,
  FingerprintOperationCode,
  FingerprintVerifyResult,
  NormalizedQrScan,
} from "@/lib/devices/types";

export {
  DEVICE_FP_CONNECTION_KEY,
  DEVICE_QR_CONNECTION_KEY,
  DEFAULT_FP_PROVIDER,
  DEFAULT_QR_PROVIDER,
  resolveFingerprintDeviceConfig,
  resolveQrDeviceConfig,
} from "@/lib/devices/config";

export {
  createDefaultQrAdapters,
  createQrAdapter,
  isQrProviderSupported,
  listQrProviderIds,
} from "@/lib/devices/qr/registry";

export {
  createFingerprintAdapter,
  isFingerprintProviderSupported,
  listFingerprintProviderIds,
  registerFingerprintProvider,
} from "@/lib/devices/fingerprint/registry";

export { probeWindowsDevices } from "@/lib/devices/windows-probe";
export { getDeviceIntegrationStatus } from "@/lib/devices/device-status.service";
export {
  enrollVisitorFingerprint,
  getVisitorFingerprintStatus,
  verifyVisitorFingerprint,
} from "@/lib/devices/fingerprint.service";
