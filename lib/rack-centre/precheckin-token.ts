import { createHash, randomUUID } from "node:crypto";

const TOKEN_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PRECHECK_INVALID_MESSAGE = "This pre-check-in link is not valid.";
export const PRECHECK_EXPIRED_MESSAGE = "This pre-check-in link has expired.";
export const PRECHECK_REVOKED_MESSAGE = "This pre-check-in link has been revoked.";

export type PreCheckInAccessCode = "PRECHECK_INVALID" | "PRECHECK_EXPIRED" | "PRECHECK_REVOKED";

export type InvitationAccessDecision =
  | { ok: true }
  | { ok: false; code: PreCheckInAccessCode; message: string };

/** Opaque invitation id. Only the SHA-256 of this value is stored. */
export function generateInvitationToken(): string {
  return randomUUID();
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}

export function isInvitationTokenShape(token: string): boolean {
  return TOKEN_PATTERN.test(token.trim());
}

export type InvitationDisplayStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "EXPIRED"
  | "REVOKED";

/** One status for staff screens. Revoked wins, then expiry, then completion. */
export function resolveInvitationStatus(
  record: {
    revokedAt: Date | null;
    expiresAt: Date;
    status: "IN_PROGRESS" | "COMPLETED" | "REVOKED";
    qrExpiresAt?: Date | null;
  } | null,
  now: Date,
): InvitationDisplayStatus {
  if (!record) {
    return "NOT_STARTED";
  }
  if (record.revokedAt || record.status === "REVOKED") {
    return "REVOKED";
  }
  const decision = decideInvitationAccess(record, now);
  if (!decision.ok && decision.code === "PRECHECK_EXPIRED") {
    return "EXPIRED";
  }
  if (record.status === "COMPLETED") {
    return "COMPLETED";
  }
  return "IN_PROGRESS";
}

export function decideInvitationAccess(
  record: {
    revokedAt: Date | null;
    expiresAt: Date;
    status: "IN_PROGRESS" | "COMPLETED" | "REVOKED";
    qrExpiresAt?: Date | null;
  } | null,
  now: Date,
): InvitationAccessDecision {
  if (!record) {
    return { ok: false, code: "PRECHECK_INVALID", message: PRECHECK_INVALID_MESSAGE };
  }
  if (record.revokedAt || record.status === "REVOKED") {
    return { ok: false, code: "PRECHECK_REVOKED", message: PRECHECK_REVOKED_MESSAGE };
  }
  const usableUntil = record.status === "COMPLETED" && record.qrExpiresAt && record.qrExpiresAt > record.expiresAt
    ? record.qrExpiresAt
    : record.expiresAt;
  if (usableUntil.getTime() <= now.getTime()) {
    return { ok: false, code: "PRECHECK_EXPIRED", message: PRECHECK_EXPIRED_MESSAGE };
  }
  return { ok: true };
}

export function shouldBlockVisitQr(input: {
  flagEnabled: boolean;
  rackLinked: boolean;
  completed: boolean;
}): boolean {
  if (!input.flagEnabled || !input.rackLinked) {
    return false;
  }
  return !input.completed;
}

export function invitationExpiry(input: { now: Date; windowEnd: Date | null }): Date {
  const fallback = new Date(input.now.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (!input.windowEnd) {
    return fallback;
  }
  return input.windowEnd.getTime() < fallback.getTime() ? input.windowEnd : fallback;
}
