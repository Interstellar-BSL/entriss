/**
 * Maps known check-in / kiosk policy codes to visitor-facing titles and labels.
 * Prefer these over a generic "Check-in failed" when the blocker is known.
 */

export type KioskBlockerTone = "ready" | "warning" | "danger" | "neutral";

export type KioskBlockerMessage = {
  code: string;
  title: string;
  message: string;
  tone: KioskBlockerTone;
  label: string;
};

const KNOWN: Record<string, Omit<KioskBlockerMessage, "code">> = {
  READY: {
    title: "Ready for check-in",
    message: "You can confirm and check in.",
    tone: "ready",
    label: "Ready",
  },
  OUTSIDE_VISIT_HOURS: {
    title: "Outside operating hours",
    message: "Check-in is unavailable outside branch operating hours.",
    tone: "warning",
    label: "Outside hours",
  },
  ACCESS_TOO_EARLY: {
    title: "Outside approved access window",
    message: "Access is not open yet for this request. Please wait until your window starts.",
    tone: "warning",
    label: "Too early",
  },
  ACCESS_WINDOW_EXPIRED: {
    title: "Outside approved access window",
    message: "This access request window has ended. Please see the reception officer.",
    tone: "danger",
    label: "Window expired",
  },
  IDENTITY_REQUIRED: {
    title: "Identity verification required",
    message: "Complete identity verification before check-in.",
    tone: "warning",
    label: "Identity required",
  },
  HSE_REQUIRED: {
    title: "HSE induction required",
    message: "Complete HSE induction before access can be granted.",
    tone: "warning",
    label: "HSE required",
  },
  FINGERPRINT_REQUIRED: {
    title: "Fingerprint enrollment required",
    message: "Fingerprint enrollment is required before check-in can complete.",
    tone: "warning",
    label: "Fingerprint required",
  },
  FINGERPRINT_UNAVAILABLE: {
    title: "Fingerprint reader unavailable",
    message:
      "The fingerprint reader is not ready on this workstation. A reception officer can assist.",
    tone: "warning",
    label: "Reader unavailable",
  },
  QR_SCAN_FAILED: {
    title: "QR scan failed",
    message: "The visit code could not be read. Rescan or use Find My Visit.",
    tone: "danger",
    label: "Scan failed",
  },
  ALREADY_CHECKED_IN: {
    title: "Visitor already checked in",
    message: "This visit is already checked in. Use Check-Out when leaving.",
    tone: "warning",
    label: "Already in",
  },
  ALREADY_CHECKED_OUT: {
    title: "Visitor already checked out",
    message: "This visit has already been completed.",
    tone: "neutral",
    label: "Already out",
  },
  KIOSK_DISABLED: {
    title: "Kiosk unavailable",
    message: "Self-service check-in is disabled at this location.",
    tone: "danger",
    label: "Kiosk disabled",
  },
  PHOTO_REQUIRED: {
    title: "Photo required",
    message: "A visitor photo is required before check-in.",
    tone: "warning",
    label: "Photo required",
  },
  DOCUMENTS_REQUIRED: {
    title: "Documents required",
    message: "Identification documents are required before check-in.",
    tone: "warning",
    label: "Documents required",
  },
};

export function resolveKioskBlocker(
  code: string | null | undefined,
  fallbackMessage?: string | null,
): KioskBlockerMessage {
  const key = (code ?? "").trim().toUpperCase();
  const known = KNOWN[key];
  if (known) {
    return { code: key, ...known, message: fallbackMessage?.trim() || known.message };
  }
  return {
    code: key || "UNKNOWN",
    title: "Check-in blocked",
    message: fallbackMessage?.trim() || "Check-in could not continue. Please see the reception officer.",
    tone: "danger",
    label: "Blocked",
  };
}

export function statusClassForTone(tone: KioskBlockerTone): string {
  switch (tone) {
    case "ready":
      return "status success";
    case "warning":
      return "status warning";
    case "danger":
      return "status danger";
    default:
      return "status";
  }
}
