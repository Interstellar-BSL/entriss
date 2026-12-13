import { storedImageUrl } from "@/lib/rack-centre/stored-image";

/** Keep camera/upload payloads inside the same draft limits as pre-check-in sanitize. */
export const PRECHECK_PHOTO_MAX_DATA_URL_LENGTH = 1_600_000;
export const PRECHECK_PHOTO_MAX_FILE_BYTES = 1_200_000;
export const PRECHECK_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

const ACCEPTED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export type PreCheckPhotoValidation =
  | { ok: true; dataUrl: string; source: "camera" | "upload" | "profile" }
  | { ok: false; message: string };

export function isAcceptedPhotoDataUrl(value: unknown): boolean {
  if (typeof value !== "string") {
    return false;
  }
  const text = value.trim();
  if (!storedImageUrl(text)) {
    return false;
  }
  if (text.startsWith("data:image/")) {
    const mime = text.slice("data:".length, text.indexOf(";")).toLowerCase();
    return ACCEPTED_MIME.has(mime) && text.length <= PRECHECK_PHOTO_MAX_DATA_URL_LENGTH;
  }
  // Existing https/http/absolute profile photos are reusable when already persisted.
  return text.length <= PRECHECK_PHOTO_MAX_DATA_URL_LENGTH;
}

export function validatePreCheckPhotoFile(file: File): { ok: true } | { ok: false; message: string } {
  if (!ACCEPTED_MIME.has(file.type)) {
    return {
      ok: false,
      message: "Use a JPEG, PNG, or WebP photograph.",
    };
  }
  if (file.size > PRECHECK_PHOTO_MAX_FILE_BYTES) {
    return {
      ok: false,
      message: "Choose a photo smaller than about 1 MB.",
    };
  }
  return { ok: true };
}

export function validatePreCheckPhotoDataUrl(
  value: unknown,
  source: "camera" | "upload" | "profile" = "upload",
): PreCheckPhotoValidation {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, message: "A visitor photograph is required." };
  }
  const text = value.trim();
  if (isAcceptedPhotoDataUrl(text)) {
    return { ok: true, dataUrl: text, source };
  }
  if (
    !text.startsWith("data:image/") &&
    !text.startsWith("http://") &&
    !text.startsWith("https://") &&
    !text.startsWith("/")
  ) {
    return {
      ok: false,
      message: "A filename alone is not a photograph. Take or upload a photo.",
    };
  }
  return {
    ok: false,
    message: "That image could not be used. Take or upload a smaller JPEG, PNG, or WebP photo.",
  };
}

/**
 * Downscale a camera frame to a JPEG data URL suitable for pre-check-in persistence.
 * Browser-only (uses canvas).
 */
export function canvasFrameToJpegDataUrl(
  source: CanvasImageSource,
  width: number,
  height: number,
  options?: { maxEdge?: number; quality?: number },
): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const maxEdge = options?.maxEdge ?? 960;
  const quality = options?.quality ?? 0.85;
  const safeWidth = Math.max(1, width || 640);
  const safeHeight = Math.max(1, height || 480);
  const scale = Math.min(1, maxEdge / Math.max(safeWidth, safeHeight));
  const targetWidth = Math.max(1, Math.round(safeWidth * scale));
  const targetHeight = Math.max(1, Math.round(safeHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    return null;
  }
  context.drawImage(source, 0, 0, targetWidth, targetHeight);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return isAcceptedPhotoDataUrl(dataUrl) ? dataUrl : null;
}

export type BiometricJourneyStatus = {
  capture: string;
  enrollment: string;
  verification: string;
  limitation: string;
};

/**
 * Truthful biometric journey labels for P6/P8/P9 until enrollment + matching exist.
 * Capture success must never be presented as enrollment or verification.
 */
export function presentBiometricJourneyStatus(input: {
  captureSucceeded?: boolean;
  enrollmentConfirmed?: boolean;
  verificationSucceeded?: boolean;
  enrollmentServiceAvailable?: boolean;
  matchingServiceAvailable?: boolean;
}): BiometricJourneyStatus {
  const capture = input.captureSucceeded ? "Captured" : "Not started";
  const enrollment = input.enrollmentConfirmed
    ? "Enrolled"
    : input.enrollmentServiceAvailable
      ? "Not enrolled"
      : "Enrollment unavailable";
  const verification = input.verificationSucceeded
    ? "Verified"
    : input.matchingServiceAvailable
      ? "Not verified"
      : "Verification unavailable";
  return {
    capture,
    enrollment,
    verification,
    limitation:
      "Fingerprint capture confirms presence at the kiosk. Biometric enrollment and matching are not available yet.",
  };
}
