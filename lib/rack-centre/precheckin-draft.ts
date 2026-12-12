import { PRECHECK_STEPS, emptyDraft, type PreCheckInDraft } from "@/components/rack-centre/precheckin/types";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** ~1.2MB of base64 payload keeps drafts inside practical JSON limits. */
const MAX_PHOTO_DATA_URL_LENGTH = 1_600_000;

export function completionPercentage(step: number, submitted: boolean): number {
  if (submitted) {
    return 100;
  }
  const clamped = Math.min(PRECHECK_STEPS.length - 1, Math.max(0, Math.floor(step)));
  return Math.round(((clamped + 1) / PRECHECK_STEPS.length) * 100);
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim().slice(0, max);
}

function sanitizePhotoDataUrl(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  const trimmed = value.trim();
  if (!trimmed.startsWith("data:image/")) {
    return "";
  }
  if (trimmed.length > MAX_PHOTO_DATA_URL_LENGTH) {
    return "";
  }
  if (!storedImageUrl(trimmed)) {
    return "";
  }
  return trimmed;
}

function sanitizeDocuments(value: unknown): PreCheckInDraft["documents"] {
  if (!Array.isArray(value)) {
    return [];
  }
  const documents: PreCheckInDraft["documents"] = [];
  for (const entry of value.slice(0, 3)) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const record = entry as { label?: unknown; imageUrl?: unknown };
    const imageUrl = sanitizePhotoDataUrl(record.imageUrl);
    if (!imageUrl) {
      continue;
    }
    documents.push({
      label: text(record.label, 80) || "Identification document",
      imageUrl,
    });
  }
  return documents;
}

export function sanitizePreCheckDraft(value: unknown, reference = ""): PreCheckInDraft {
  const record = value && typeof value === "object" ? (value as Partial<PreCheckInDraft>) : {};
  const step = typeof record.step === "number" && Number.isFinite(record.step)
    ? Math.min(PRECHECK_STEPS.length - 1, Math.max(0, Math.floor(record.step)))
    : 0;
  const photoDataUrl = sanitizePhotoDataUrl(record.photoDataUrl);
  return {
    ...emptyDraft(reference),
    step,
    reference: text(record.reference, 100) || reference,
    email: text(record.email, 320),
    visitorName: text(record.visitorName, 200),
    company: text(record.company, 255),
    phone: text(record.phone, 30),
    designation: text(record.designation, 120),
    photoName: text(record.photoName, 255),
    photoDataUrl,
    documents: sanitizeDocuments(record.documents),
    devices: typeof record.devices === "string" ? record.devices.slice(0, 500) : "",
    identityConfirmed: record.identityConfirmed === true,
    policiesAcknowledged: record.policiesAcknowledged === true,
    safetyAcknowledged: record.safetyAcknowledged === true,
    submitted: record.submitted === true,
  };
}

export function preCheckDraftProblems(draft: PreCheckInDraft): string | null {
  if (!draft.reference.trim() || !EMAIL_PATTERN.test(draft.email.trim())) {
    return "Enter the request reference and a valid email address.";
  }
  if (draft.phone.replace(/\D/g, "").length < 7) {
    return "Enter a phone number to continue.";
  }
  const hasPhoto = Boolean(storedImageUrl(draft.photoDataUrl));
  if (!hasPhoto && !draft.photoName.trim()) {
    return "Upload a visitor photo to continue.";
  }
  if (!hasPhoto) {
    return "Upload a visitor photo to continue. A filename alone is not enough.";
  }
  if (!draft.policiesAcknowledged) {
    return "Acknowledge the visitor policies.";
  }
  if (!draft.safetyAcknowledged) {
    return "Complete the site safety induction.";
  }
  return null;
}

export function draftHasPersistedPhoto(draft: Pick<PreCheckInDraft, "photoDataUrl">): boolean {
  return Boolean(storedImageUrl(draft.photoDataUrl));
}
