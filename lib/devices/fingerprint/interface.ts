import type {
  DeviceRuntimeStatus,
  FingerprintCaptureResult,
  FingerprintEnrollResult,
  FingerprintVerifyResult,
} from "@/lib/devices/types";

export interface FingerprintEnrollInput {
  visitorId: string;
  visitId: string | null;
  consentConfirmed: boolean;
  /** Opaque capture sample from a prior capture() call when the provider needs it. */
  sampleRef?: string;
}

export interface FingerprintVerifyInput {
  visitorId: string;
  visitId: string | null;
  enrollmentRef: string;
  sampleRef?: string;
}

export interface FingerprintAdapter {
  readonly providerId: string;
  readonly displayName: string;
  /** Whether templates from this provider can be used by another provider. */
  readonly templatesPortable: boolean;

  initialize(): Promise<void>;
  detect(): Promise<DeviceRuntimeStatus>;
  connect(): Promise<DeviceRuntimeStatus>;
  disconnect(): Promise<void>;
  getStatus(): Promise<DeviceRuntimeStatus>;
  capture(): Promise<FingerprintCaptureResult>;
  enroll(input: FingerprintEnrollInput): Promise<FingerprintEnrollResult>;
  verify(input: FingerprintVerifyInput): Promise<FingerprintVerifyResult>;
  cancelOperation(): Promise<void>;
}
