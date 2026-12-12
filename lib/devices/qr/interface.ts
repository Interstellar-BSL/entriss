import type { DeviceRuntimeStatus, NormalizedQrScan } from "@/lib/devices/types";

export type QrScanHandler = (scan: NormalizedQrScan) => void;

export interface QrScannerAdapter {
  readonly providerId: string;
  readonly displayName: string;

  initialize(): Promise<void>;
  detect(): Promise<DeviceRuntimeStatus>;
  startScan(onScan: QrScanHandler): Promise<void>;
  stopScan(): Promise<void>;
  handleScan(rawPayload: string): NormalizedQrScan;
  validatePayload(rawPayload: string): { ok: boolean; token: string; reason?: string };
  getStatus(): Promise<DeviceRuntimeStatus>;
  disconnect(): Promise<void>;
}
