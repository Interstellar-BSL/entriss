import { z } from "zod";

import { normalizePhone } from "@/lib/validations/visitor";

import {
  assessIdentityMatch,
  type IdentityMatchChannel,
  type IdentityMatchResult,
} from "@/lib/rack-centre/visitor-identity-match";

export const LOCAL_PARTNER_PREFIX = "local:";

export const IDENTITY_RESOLUTION = {
  reuseConfirmed: "reuse_confirmed",
  createSeparate: "create_separate",
} as const;

export type IdentityResolution =
  (typeof IDENTITY_RESOLUTION)[keyof typeof IDENTITY_RESOLUTION];

export const addBatchVisitorSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the visitor's full name.").max(200),
  company: z.string().trim().max(255).optional().or(z.literal("")),
  email: z.email("Enter a valid email address.").transform((value) => value.toLowerCase().trim()),
  phone: z
    .string()
    .trim()
    .min(5, "Enter a phone number.")
    .max(30)
    .transform(normalizePhone),
  designation: z.string().trim().max(120).optional().or(z.literal("")),
  reason: z
    .string()
    .trim()
    .min(3, "Enter the reason this visitor is being added.")
    .max(1000),
  /** Operator confirmation only. This does not record an Odoo approval. */
  operatorConfirmed: z.boolean().refine((value) => value === true, {
    message: "Confirm that this visitor is authorized under the selected request.",
  }),
  /**
   * Required when email/phone matches an existing profile with a different name.
   * reuse_confirmed keeps the stored profile name.
   * create_separate creates a new profile and does not rename the original.
   */
  identityResolution: z
    .enum([IDENTITY_RESOLUTION.reuseConfirmed, IDENTITY_RESOLUTION.createSeparate])
    .optional(),
  /**
   * Explicit LIVE Odoo write for this visitor only.
   * Requires INTEGRATION_SYNC, ODOO_AUTHORIZED_LIVE_OPS, and a write token.
   * Does not flip organization outbound mode.
   */
  authorizeLiveOdooSync: z.boolean().optional(),
});

export type AddBatchVisitorInput = z.infer<typeof addBatchVisitorSchema>;

/** Approved Odoo requests only — batch add must not target cancelled / draft rows. */
export function isApprovedAccessRequest(sourceStatus: string | null | undefined): boolean {
  const status = sourceStatus?.trim().toLowerCase() ?? "";
  return status === "approved" || status === "approve";
}

/** Matches the batch add check: a missing end, or an end that is still ahead. */
export function isInsideAccessWindow(windowEnd: string | Date | null, now: Date): boolean {
  if (!windowEnd) {
    return true;
  }
  const end = windowEnd instanceof Date ? windowEnd : new Date(windowEnd);
  return Number.isFinite(end.getTime()) && end.getTime() >= now.getTime();
}

export function splitVisitorName(fullName: string): { firstName: string; lastName: string } | null {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) {
    return null;
  }
  return {
    firstName: parts[0]!.slice(0, 100),
    lastName: parts.slice(1).join(" ").slice(0, 100),
  };
}

export interface BatchRequestLink {
  accessRequestId: string;
  reference: string;
  windowEnd: Date | null;
}

export type BatchDuplicateDecision =
  | { outcome: "create" }
  | { outcome: "reuse" }
  | { outcome: "already-on-request"; reference: string }
  | { outcome: "active-elsewhere"; reference: string }
  | {
      outcome: "identity-conflict";
      match: IdentityMatchResult;
      matchedBy: Exclude<IdentityMatchChannel, "none">;
    };

export function decideBatchDuplicate(input: {
  matched: boolean;
  targetRequestId: string;
  links: BatchRequestLink[];
  now: Date;
  identity?: IdentityMatchResult | null;
  identityResolution?: IdentityResolution | null;
}): BatchDuplicateDecision {
  const onTarget = input.links.find((link) => link.accessRequestId === input.targetRequestId);
  if (onTarget) {
    return { outcome: "already-on-request", reference: onTarget.reference };
  }

  const elsewhere = input.links.find(
    (link) =>
      link.accessRequestId !== input.targetRequestId &&
      (link.windowEnd === null || link.windowEnd.getTime() >= input.now.getTime()),
  );
  if (elsewhere) {
    return { outcome: "active-elsewhere", reference: elsewhere.reference };
  }

  if (!input.matched) {
    return { outcome: "create" };
  }

  const identity = input.identity;
  if (identity?.outcome === "name_conflict") {
    if (input.identityResolution === IDENTITY_RESOLUTION.reuseConfirmed) {
      return { outcome: "reuse" };
    }
    if (input.identityResolution === IDENTITY_RESOLUTION.createSeparate) {
      return { outcome: "create" };
    }
    const matchedBy = identity.channel === "none" ? "email" : identity.channel;
    return {
      outcome: "identity-conflict",
      match: identity,
      matchedBy,
    };
  }

  return { outcome: "reuse" };
}

export function batchDuplicateMessage(decision: BatchDuplicateDecision): string | null {
  if (decision.outcome === "already-on-request") {
    return `This visitor is already on ${decision.reference}.`;
  }
  if (decision.outcome === "active-elsewhere") {
    return `This visitor is already on another active request (${decision.reference}).`;
  }
  if (decision.outcome === "identity-conflict") {
    const existing = decision.match.existingName ?? "an existing visitor";
    return `The ${decision.matchedBy} matches ${existing}, but the entered name is ${decision.match.enteredName}. Confirm whether this is the same person or create a separate profile.`;
  }
  return null;
}

export function evaluateBatchIdentity(input: {
  enteredName: string;
  existing: { firstName: string; lastName: string } | null;
  matchedBy: IdentityMatchChannel;
}) {
  return assessIdentityMatch(input);
}
