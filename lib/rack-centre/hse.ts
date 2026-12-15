import { formatDisplayDateTime } from "@/lib/datetime/display";

export const HSE_REQUIREMENT_CODE = "SITE_INDUCTION";
export const HSE_REQUIREMENT_TITLE = "Site safety induction";
export const HSE_COURSE_VERSION = "1";
export const HSE_VALIDITY_DAYS = 365;
export const HSE_EXPIRING_SOON_DAYS = 30;

export const HSE_CHECK_IN_MESSAGE =
  "HSE induction is required before access can be granted.";

export const HSE_AUDIT = {
  started: "HSE_STARTED",
  completed: "HSE_COMPLETED",
  expired: "HSE_EXPIRED",
  override: "HSE_OVERRIDE",
} as const;

export type HseStoredStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "EXPIRED";

export type HseDisplayStatus = "Not started" | "In progress" | "Valid" | "Expired";

export function hseStatusLabel(status: HseStoredStatus): HseDisplayStatus {
  switch (status) {
    case "IN_PROGRESS":
      return "In progress";
    case "COMPLETED":
      return "Valid";
    case "EXPIRED":
      return "Expired";
    default:
      return "Not started";
  }
}

export function hseDisplayStatus(input: {
  status: HseStoredStatus;
  validUntil: Date | null;
  now: Date;
}): HseDisplayStatus {
  if (input.status === "COMPLETED") {
    if (!input.validUntil || input.validUntil.getTime() < input.now.getTime()) {
      return "Expired";
    }
    return "Valid";
  }
  return hseStatusLabel(input.status);
}

export function hseAllowsCheckIn(input: {
  required: boolean;
  status: HseStoredStatus | null;
  validUntil: Date | null;
  now: Date;
}): boolean {
  if (!input.required) {
    return true;
  }
  if (!input.status) {
    return false;
  }
  return (
    hseDisplayStatus({
      status: input.status,
      validUntil: input.validUntil,
      now: input.now,
    }) === "Valid"
  );
}

export function addValidityDays(from: Date, days: number): Date {
  const until = new Date(from.getTime());
  until.setUTCDate(until.getUTCDate() + days);
  return until;
}

export function hseCompletionNotice(input: {
  visitorName: string;
  company?: string | null;
  requestReference: string | null;
  completedAt: string | null;
  expiresAt: string | null;
}) {
  const completed = formatDisplayDateTime(input.completedAt);
  const expires = formatDisplayDateTime(input.expiresAt);

  return {
    title: "Induction completed",
    body: [
      input.visitorName,
      input.company?.trim() || null,
      input.requestReference,
      completed ? `Completed ${completed}` : null,
      expires ? `Expires ${expires}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export function isExpiringSoon(validUntil: Date | null, now: Date, withinDays = HSE_EXPIRING_SOON_DAYS) {
  if (!validUntil || validUntil.getTime() < now.getTime()) {
    return false;
  }
  const horizon = new Date(now.getTime());
  horizon.setUTCDate(horizon.getUTCDate() + withinDays);
  return validUntil.getTime() <= horizon.getTime();
}
