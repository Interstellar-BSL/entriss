import { PRECHECK_STEPS, emptyDraft, type PreCheckInDraft } from "@/components/rack-centre/precheckin/types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function sanitizePreCheckDraft(value: unknown, reference = ""): PreCheckInDraft {
  const record = value && typeof value === "object" ? (value as Partial<PreCheckInDraft>) : {};
  const step = typeof record.step === "number" && Number.isFinite(record.step)
    ? Math.min(PRECHECK_STEPS.length - 1, Math.max(0, Math.floor(record.step)))
    : 0;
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
  if (!draft.photoName.trim()) {
    return "Choose a photo to continue. Only the filename is kept.";
  }
  if (!draft.policiesAcknowledged) {
    return "Acknowledge the visitor policies.";
  }
  if (!draft.safetyAcknowledged) {
    return "Complete the site safety induction.";
  }
  return null;
}
