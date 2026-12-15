export const RETURNING_AUDIT = {
  recognised: "RETURNING_VISITOR_RECOGNISED",
  hseReused: "HSE_REUSED",
  identityReused: "IDENTITY_REUSED",
  reverificationRequired: "IDENTITY_REVERIFICATION_REQUIRED",
} as const;

export type IdentityReuse = "reuse" | "reverify" | "verify";

export interface ReturningAssessment {
  returning: boolean;
  identityReuse: IdentityReuse;
  hseReuse: boolean;
}

export function identityReuseFromLabel(label: string | null | undefined): IdentityReuse {
  if (label === "Verified") {
    return "reuse";
  }
  if (label === "Failed" || label === "Manual review") {
    return "reverify";
  }
  return "verify";
}

export function hseCanReuse(displayStatus: string | null | undefined): boolean {
  return displayStatus === "Valid" || displayStatus === "Completed";
}

export function assessReturningVisitor(input: {
  priorCompletedPreCheckIns: number;
  priorCheckIns: number;
  identityStatus: string | null;
  hseDisplayStatus: string | null;
}): ReturningAssessment {
  const identityReuse = identityReuseFromLabel(input.identityStatus);
  const hseReuse = hseCanReuse(input.hseDisplayStatus);
  const priorVisit =
    input.priorCompletedPreCheckIns > 0 || input.priorCheckIns > 0;
  return {
    returning: priorVisit || identityReuse === "reuse" || hseReuse,
    identityReuse,
    hseReuse,
  };
}

/** Advance one step, skipping identity or induction when the stored record can be reused. */
export function nextPreCheckStep(step: number, assessment: ReturningAssessment): number {
  let next = Math.min(4, Math.max(0, Math.floor(step)) + 1);
  if (!assessment.returning) {
    return next;
  }
  if (next === 2 && assessment.identityReuse === "reuse") {
    next = 3;
  }
  if (next === 3 && assessment.hseReuse) {
    next = 4;
  }
  return next;
}

/** Step backward without landing on a step this visitor does not need to repeat. */
export function previousPreCheckStep(step: number, assessment: ReturningAssessment): number {
  let previous = Math.max(0, Math.floor(step) - 1);
  if (!assessment.returning) {
    return previous;
  }
  if (previous === 3 && assessment.hseReuse) {
    previous = 2;
  }
  if (previous === 2 && assessment.identityReuse === "reuse") {
    previous = 1;
  }
  return previous;
}

export function readVisitorDesignation(snapshot: unknown, email: string | null): string {
  if (!snapshot || typeof snapshot !== "object" || !email?.trim()) {
    return "";
  }
  const visitors = (snapshot as { visitors?: unknown }).visitors;
  if (!Array.isArray(visitors)) {
    return "";
  }
  const needle = email.trim().toLowerCase();
  for (const item of visitors) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const record = item as { email?: unknown; designation?: unknown };
    const itemEmail = typeof record.email === "string" ? record.email.trim().toLowerCase() : "";
    const designation = typeof record.designation === "string" ? record.designation.trim() : "";
    if (itemEmail === needle && designation) {
      return designation.slice(0, 120);
    }
  }
  return "";
}

export function prefillVisitorProfile<T extends {
  visitorName: string;
  email: string;
  phone: string;
  company: string;
  designation: string;
}>(
  draft: T,
  profile: {
    visitorName: string;
    email: string;
    phone: string;
    company: string;
    designation: string;
  },
): T {
  return {
    ...draft,
    visitorName: draft.visitorName.trim() || profile.visitorName,
    email: draft.email.trim() || profile.email,
    phone: draft.phone.trim() || profile.phone,
    company: draft.company.trim() || profile.company,
    designation: draft.designation.trim() || profile.designation,
  };
}
