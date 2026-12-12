import { createBrowserCameraQrAdapter } from "@/lib/devices/qr/adapters/browser-camera.adapter";
import { createKeyboardWedgeQrAdapter } from "@/lib/devices/qr/adapters/keyboard-wedge.adapter";
import type { QrScannerAdapter } from "@/lib/devices/qr/interface";

const factories: Record<string, () => QrScannerAdapter> = {
  "keyboard-wedge": createKeyboardWedgeQrAdapter,
  "browser-camera": createBrowserCameraQrAdapter,
};

export function listQrProviderIds(): string[] {
  return Object.keys(factories);
}

export function isQrProviderSupported(providerId: string): boolean {
  return providerId in factories;
}

export function createQrAdapter(providerId: string): QrScannerAdapter {
  const factory = factories[providerId];
  if (!factory) {
    throw new Error(`Unsupported QR provider: ${providerId}. Register an adapter before use.`);
  }
  return factory();
}

/** Active kiosk path: USB wedge + camera fallback, both producing NormalizedQrScan. */
export function createDefaultQrAdapters(): {
  primary: QrScannerAdapter;
  fallback: QrScannerAdapter;
} {
  return {
    primary: createQrAdapter("keyboard-wedge"),
    fallback: createQrAdapter("browser-camera"),
  };
}
