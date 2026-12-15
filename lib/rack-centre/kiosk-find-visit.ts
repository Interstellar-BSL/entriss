import { findVisitByVisitorDetailsSchema } from "@/lib/validations/operations";
import { evaluateAccessWindow, formatAccessClock } from "@/lib/rack-centre/access-window";

export interface KioskLookupFields {
  reference: string;
  name: string;
  email: string;
  phone: string;
}

export type KioskLookupResult =
  | {
      ok: true;
      criteria: {
        name?: string;
        email?: string;
        phone?: string;
        reference?: string;
      };
    }
  | { ok: false; message: string };

/** At least one field. A request reference also needs a name, email, or phone. */
export function kioskLookupInput(fields: KioskLookupFields): KioskLookupResult {
  const name = fields.name.trim();
  const email = fields.email.trim();
  const phone = fields.phone.trim();
  const reference = fields.reference.trim();
  if (!name && !email && !phone && !reference) {
    return {
      ok: false,
      message: "Enter a request reference, full name, email address, or phone number.",
    };
  }
  if (reference && !name && !email && !phone) {
    return {
      ok: false,
      message: "Enter your name, email, or phone together with the request reference.",
    };
  }
  const parsed = findVisitByVisitorDetailsSchema.safeParse({
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(reference ? { reference } : {}),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: issue?.message ?? "Check the details and try again." };
  }
  return {
    ok: true,
    criteria: {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.email ? { email: parsed.data.email } : {}),
      ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
      ...(parsed.data.reference ? { reference: parsed.data.reference } : {}),
    },
  };
}

export interface KioskVisitFacts {
  status: string;
  odooAccessRequestId?: string | null;
  checkedInAt?: Date | string | null;
  checkedOutAt?: Date | string | null;
  windowStart?: Date | string | null;
  windowEnd?: Date | string | null;
}

export interface KioskVisitEligibility {
  listed: boolean;
  status: string;
}

function asDate(value: Date | string | null | undefined) {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Checkout search: only active checked-in, request-linked visits. */
export function kioskCheckoutEligibility(visit: KioskVisitFacts): KioskVisitEligibility {
  if (!visit.odooAccessRequestId) {
    return { listed: false, status: "Not linked to an approved request" };
  }
  if (visit.status === "CHECKED_OUT" || visit.checkedOutAt) {
    return { listed: false, status: "Already checked out" };
  }
  if (visit.status === "CHECKED_IN" || visit.checkedInAt) {
    return { listed: true, status: "Checked in" };
  }
  if (visit.status === "CANCELLED" || visit.status === "REJECTED") {
    return { listed: false, status: "Not eligible" };
  }
  return { listed: false, status: "Not checked in" };
}

/** Search hits that are cancelled, revoked, checked out, or not request-linked stay off the list. */
export function kioskVisitEligibility(
  visit: KioskVisitFacts,
  now: Date,
  grace: { earlyMinutes: number; lateMinutes: number } = { earlyMinutes: 0, lateMinutes: 0 },
): KioskVisitEligibility {
  if (!visit.odooAccessRequestId) {
    return { listed: false, status: "Not linked to an approved request" };
  }
  if (visit.status === "CANCELLED" || visit.status === "REJECTED") {
    return { listed: false, status: "Not eligible" };
  }
  if (visit.status === "CHECKED_OUT" || visit.checkedOutAt) {
    return { listed: false, status: "Already checked out" };
  }
  if (visit.status === "CHECKED_IN" || visit.checkedInAt) {
    return { listed: true, status: "Already checked in" };
  }
  if (visit.status === "PENDING") {
    return { listed: true, status: "Awaiting approval" };
  }
  if (visit.status !== "APPROVED") {
    return { listed: false, status: "Not eligible" };
  }

  const start = asDate(visit.windowStart);
  const end = asDate(visit.windowEnd);
  if (!start || !end) {
    return { listed: true, status: "Access window not recorded" };
  }
  const decision = evaluateAccessWindow({
    now,
    windowStart: start,
    windowEnd: end,
    earlyGraceMinutes: grace.earlyMinutes,
    lateGraceMinutes: grace.lateMinutes,
  });
  if (!decision.allowed && decision.code === "ACCESS_TOO_EARLY") {
    return { listed: true, status: "Not yet open" };
  }
  if (!decision.allowed) {
    return { listed: true, status: "Access window expired" };
  }
  return { listed: true, status: "Ready to check in" };
}

export function accessWindowSummary(
  visit: Pick<KioskVisitFacts, "windowStart" | "windowEnd">,
  now: Date,
  grace: { earlyMinutes: number; lateMinutes: number } = { earlyMinutes: 0, lateMinutes: 0 },
): { allowed: true; value: string; message: null } | { allowed: false; value: string; message: string } {
  const start = asDate(visit.windowStart);
  const end = asDate(visit.windowEnd);
  if (!start || !end) {
    return {
      allowed: false,
      value: "Not recorded",
      message: "The approved access window is not recorded.",
    };
  }
  const decision = evaluateAccessWindow({
    now,
    windowStart: start,
    windowEnd: end,
    earlyGraceMinutes: grace.earlyMinutes,
    lateGraceMinutes: grace.lateMinutes,
  });
  if (!decision.allowed && decision.code === "ACCESS_TOO_EARLY") {
    return {
      allowed: false,
      value: `Opens ${formatAccessClock(decision.effectiveStart)}`,
      message: decision.message,
    };
  }
  if (!decision.allowed) {
    return {
      allowed: false,
      value: `Expired ${formatAccessClock(decision.effectiveEnd)}`,
      message: decision.message,
    };
  }
  return {
    allowed: true,
    value: `Valid until ${formatAccessClock(decision.effectiveEnd)}`,
    message: null,
  };
}

export type KioskJourneyPhase =
  | "identify"
  | "confirm"
  | "validate"
  | "compliance"
  | "fingerprint"
  | "checkin"
  | "success";

export type KioskStepState = "completed" | "current" | "pending" | "blocked";

/** Fast check-in progress: Scan/Find → Confirm → Fingerprint → Check-In. */
const JOURNEY_ORDER = ["identify", "confirm", "fingerprint", "checkin"] as const;

/**
 * Map legacy validate/compliance blockers onto the Confirm step so outstanding
 * requirements stay visible without separate screens.
 */
export function kioskJourneyStates(
  phase: KioskJourneyPhase,
  blocked: "validate" | "compliance" | null = null,
): KioskStepState[] {
  const normalizedPhase: (typeof JOURNEY_ORDER)[number] =
    phase === "validate" || phase === "compliance" ? "confirm" : phase === "success" ? "checkin" : phase === "identify" || phase === "confirm" || phase === "fingerprint" || phase === "checkin" ? phase : "confirm";

  if (phase === "identify") {
    return ["current", "pending", "pending", "pending"];
  }
  if (phase === "success") {
    return ["completed", "completed", "completed", "completed"];
  }
  const index = JOURNEY_ORDER.indexOf(normalizedPhase);
  return JOURNEY_ORDER.map((_name, position) => {
    if (blocked && position === 1) {
      return "blocked";
    }
    if (position < index) {
      return "completed";
    }
    if (position === index) {
      return "current";
    }
    return "pending";
  });
}

/** Uses a recorded declaration. A missing declaration stays "Not recorded". */
export function deviceDeclarationLabel(input: {
  summary: string;
  visitId: string;
  items: Array<{ visitId: string | null; type: string }>;
}) {
  const forVisit = input.items.filter((item) => item.visitId === input.visitId);
  if (forVisit.length === 0) {
    return input.summary.trim() || "Not recorded";
  }
  const declared = forVisit.filter((item) => item.type !== "No devices declared");
  if (declared.length === 0) {
    return "No devices declared";
  }
  return declared.length === 1 ? "1 declared" : `${declared.length} declared`;
}
