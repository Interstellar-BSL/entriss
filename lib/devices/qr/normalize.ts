import type { NormalizedQrScan } from "@/lib/devices/types";
import {
  bufferLooksComplete,
  extractQrTokenFromPayload,
} from "@/lib/kiosk/qr-wedge";

/**
 * Normalize any adapter payload into the same scan shape.
 * Server-side QR validation remains authoritative — this only shapes client capture.
 */
export function normalizeQrPayload(
  rawPayload: string,
  source: NormalizedQrScan["source"],
  provider: string,
  capturedAt = new Date().toISOString(),
): NormalizedQrScan {
  const token = extractQrTokenFromPayload(rawPayload);
  return {
    rawPayload,
    token,
    capturedAt,
    source,
    provider,
  };
}

export function validateQrPayloadShape(rawPayload: string): {
  ok: boolean;
  token: string;
  reason?: string;
} {
  const token = extractQrTokenFromPayload(rawPayload);
  if (!token) {
    return { ok: false, token: "", reason: "Empty QR payload" };
  }
  if (token.length < 8) {
    return { ok: false, token, reason: "QR payload too short" };
  }
  if (token.length > 2048) {
    return { ok: false, token: token.slice(0, 2048), reason: "QR payload too long" };
  }
  if (!bufferLooksComplete(token)) {
    return {
      ok: false,
      token,
      reason: "Incomplete QR token (truncated or partial scan)",
    };
  }
  return { ok: true, token };
}
