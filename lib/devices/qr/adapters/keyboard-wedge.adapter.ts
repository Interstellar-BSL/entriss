import type { QrScanHandler, QrScannerAdapter } from "@/lib/devices/qr/interface";
import { normalizeQrPayload, validateQrPayloadShape } from "@/lib/devices/qr/normalize";
import type { DeviceRuntimeStatus, NormalizedQrScan } from "@/lib/devices/types";
import {
  createWedgeBufferState,
  reduceWedgeKey,
  type WedgeBufferState,
} from "@/lib/kiosk/qr-wedge";

/**
 * USB QR scanners that emulate a keyboard (e.g. CECON CEO01GT-OM).
 * Manufacturer-agnostic: any HID keyboard-wedge scanner works through this adapter.
 */
export class KeyboardWedgeQrAdapter implements QrScannerAdapter {
  readonly providerId = "keyboard-wedge";
  readonly displayName = "USB keyboard-wedge scanner";

  private listening = false;
  private handler: QrScanHandler | null = null;
  private buffer: WedgeBufferState = createWedgeBufferState();
  private keyListener: ((event: KeyboardEvent) => void) | null = null;
  private lastSuccessAt: string | null = null;
  private lastError: string | null = null;

  async initialize(): Promise<void> {
    this.buffer = createWedgeBufferState();
  }

  async detect(): Promise<DeviceRuntimeStatus> {
    return this.getStatus();
  }

  async startScan(onScan: QrScanHandler): Promise<void> {
    if (typeof window === "undefined") {
      this.lastError = "Keyboard-wedge scanning requires a browser workstation";
      throw new Error(this.lastError);
    }
    await this.stopScan();
    this.handler = onScan;
    this.listening = true;
    this.buffer = createWedgeBufferState();

    this.keyListener = (event: KeyboardEvent) => {
      if (!this.listening) {
        return;
      }
      const result = reduceWedgeKey(
        this.buffer,
        {
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          target: event.target,
        },
        Date.now(),
      );
      if (result.kind === "ignored") {
        return;
      }
      this.buffer = result.state;
      if (result.kind === "submit") {
        event.preventDefault();
        const scan = this.handleScan(result.token);
        this.lastSuccessAt = scan.capturedAt;
        this.lastError = null;
        this.handler?.(scan);
      }
    };

    window.addEventListener("keydown", this.keyListener);
  }

  async stopScan(): Promise<void> {
    this.listening = false;
    this.handler = null;
    if (this.keyListener && typeof window !== "undefined") {
      window.removeEventListener("keydown", this.keyListener);
    }
    this.keyListener = null;
    this.buffer = createWedgeBufferState();
  }

  handleScan(rawPayload: string): NormalizedQrScan {
    return normalizeQrPayload(rawPayload, "keyboard-wedge", this.providerId);
  }

  validatePayload(rawPayload: string) {
    return validateQrPayloadShape(rawPayload);
  }

  async getStatus(): Promise<DeviceRuntimeStatus> {
    const browser = typeof window !== "undefined";
    return {
      deviceType: "qr_scanner",
      provider: this.providerId,
      model: null,
      connectionMethod: "usb-hid-keyboard",
      enabled: true,
      availability: browser ? "available" : "unavailable",
      health: browser ? "ready" : "unknown",
      message: browser
        ? "Keyboard-wedge adapter ready — any USB HID keyboard scanner can inject scans"
        : "Keyboard-wedge adapter is browser-only",
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
    };
  }

  async disconnect(): Promise<void> {
    await this.stopScan();
  }
}

export function createKeyboardWedgeQrAdapter(): QrScannerAdapter {
  return new KeyboardWedgeQrAdapter();
}
