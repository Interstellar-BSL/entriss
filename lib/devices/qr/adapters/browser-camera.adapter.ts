import type { QrScanHandler, QrScannerAdapter } from "@/lib/devices/qr/interface";
import { normalizeQrPayload, validateQrPayloadShape } from "@/lib/devices/qr/normalize";
import type { DeviceRuntimeStatus, NormalizedQrScan } from "@/lib/devices/types";

/**
 * Browser camera QR adapter (html5-qrcode / BarcodeDetector path).
 * Capture UI remains in the kiosk scanner component; this adapter normalizes
 * results so camera and USB wedge share one scan contract.
 */
export class BrowserCameraQrAdapter implements QrScannerAdapter {
  readonly providerId = "browser-camera";
  readonly displayName = "Browser camera scanner";

  private handler: QrScanHandler | null = null;
  private active = false;
  private lastSuccessAt: string | null = null;
  private lastError: string | null = null;
  private cameraReady = false;

  async initialize(): Promise<void> {
    this.active = false;
    this.handler = null;
  }

  async detect(): Promise<DeviceRuntimeStatus> {
    return this.getStatus();
  }

  /** Register the scan callback used when the camera component emits a decode. */
  async startScan(onScan: QrScanHandler): Promise<void> {
    this.handler = onScan;
    this.active = true;
  }

  async stopScan(): Promise<void> {
    this.active = false;
    this.handler = null;
  }

  handleScan(rawPayload: string): NormalizedQrScan {
    const scan = normalizeQrPayload(rawPayload, "browser-camera", this.providerId);
    if (this.active) {
      this.lastSuccessAt = scan.capturedAt;
      this.lastError = null;
      this.handler?.(scan);
    }
    return scan;
  }

  validatePayload(rawPayload: string) {
    return validateQrPayloadShape(rawPayload);
  }

  setCameraReady(ready: boolean, error?: string | null) {
    this.cameraReady = ready;
    this.lastError = error ?? null;
  }

  async getStatus(): Promise<DeviceRuntimeStatus> {
    const browser = typeof window !== "undefined";
    const media =
      browser && typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
    let availability: DeviceRuntimeStatus["availability"] = "unavailable";
    let health: DeviceRuntimeStatus["health"] = "unknown";
    let message = "Browser camera adapter requires a secure browser context";

    if (!browser) {
      message = "Browser camera adapter is client-only";
    } else if (!media) {
      availability = "unsupported";
      health = "error";
      message = "Camera API unavailable in this browser";
    } else if (this.cameraReady) {
      availability = "available";
      health = "ready";
      message = "Camera scanner ready";
    } else if (this.lastError) {
      availability = "error";
      health = "error";
      message = this.lastError;
    } else {
      availability = "available";
      health = "degraded";
      message = "Camera adapter registered; awaiting camera permission";
    }

    return {
      deviceType: "qr_scanner",
      provider: this.providerId,
      model: null,
      connectionMethod: "browser-camera",
      enabled: true,
      availability,
      health,
      message,
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
    };
  }

  async disconnect(): Promise<void> {
    await this.stopScan();
    this.cameraReady = false;
  }
}

export function createBrowserCameraQrAdapter(): QrScannerAdapter {
  return new BrowserCameraQrAdapter();
}
