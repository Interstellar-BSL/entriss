import { z } from "zod";

import { normalizePhone } from "@/lib/validations/visitor";

export const LOCAL_PARTNER_PREFIX = "local:";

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
});

export type AddBatchVisitorInput = z.infer<typeof addBatchVisitorSchema>;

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
  | { outcome: "active-elsewhere"; reference: string };

export function decideBatchDuplicate(input: {
  matched: boolean;
  targetRequestId: string;
  links: BatchRequestLink[];
  now: Date;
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

  return input.matched ? { outcome: "reuse" } : { outcome: "create" };
}

export function batchDuplicateMessage(decision: BatchDuplicateDecision): string | null {
  if (decision.outcome === "already-on-request") {
    return `This visitor is already on ${decision.reference}.`;
  }
  if (decision.outcome === "active-elsewhere") {
    return `This visitor is already on another active request (${decision.reference}).`;
  }
  return null;
}
