export const OUTBOUND_MAX_ATTEMPTS = 3;

/** Delays after attempt 1 and attempt 2. The third failure is final. */
export const OUTBOUND_RETRY_DELAYS_MS = [30_000, 120_000] as const;

/** Soft wait when a dependent visitor id is not yet confirmed. Does not burn attempts. */
export const OUTBOUND_DEPENDENCY_DELAY_MS = 30_000;

export const WRITE_TOKEN_MISSING_MESSAGE =
  "ODOO_WRITE_TOKEN is not configured. Live outbound writes require a dedicated write token.";

export type OutboundMode = "SIMULATED" | "LIVE";
export type OutboundEventType =
  | "VISITOR_ADDED"
  | "VISITOR_UPDATED"
  | "CHECK_IN"
  | "CHECK_OUT"
  | "CARD_ISSUED"
  | "CARD_RETURNED";
export type OutboundStatus = "PENDING" | "SUCCEEDED" | "FAILED";

export interface OutboundDeliveryResult {
  accepted: boolean;
  retryable: boolean;
  /** When true, delivery was deferred waiting on a dependency — do not increment attemptCount. */
  deferred?: boolean;
  statusCode: number;
  body: Record<string, unknown>;
  acknowledgment?: Record<string, unknown> | null;
}

export interface OutboundAttemptState {
  status: OutboundStatus;
  attemptCount: number;
  retryable: boolean;
  nextAttemptAt: Date | null;
}

export function visitorAddedKey(requestVisitorId: string) {
  return `visitor-added:${requestVisitorId}`;
}

export function visitorUpdatedKey(requestVisitorId: string, fieldHash: string) {
  return `visitor-updated:${requestVisitorId}:${fieldHash}`;
}

export function checkInKey(visitId: string) {
  return `check-in:${visitId}`;
}

export function checkOutKey(visitId: string) {
  return `check-out:${visitId}`;
}

export interface CheckInDependencyEvent {
  eventType: "CHECK_IN" | "CARD_ISSUED";
  status: OutboundStatus;
  mode: OutboundMode;
  acknowledged: boolean;
  retryable: boolean;
}

export type CheckoutDependencyDecision =
  | "ready"
  | "defer"
  | "reconcile";

export function decideCheckoutDependency(
  events: CheckInDependencyEvent[],
): CheckoutDependencyDecision {
  const acknowledged = events.some(
    (event) =>
      event.eventType === "CHECK_IN" &&
      event.mode === "LIVE" &&
      event.status === "SUCCEEDED" &&
      event.acknowledged,
  );

  if (acknowledged) {
    return "ready";
  }

  const pending = events.some(
    (event) =>
      event.mode === "LIVE" &&
      event.retryable &&
      event.status !== "SUCCEEDED",
  );

  return pending ? "defer" : "reconcile";
}

export function cardIssuedKey(visitId: string, cardNumber: string) {
  return `card-issued:${visitId}:${cardNumber}`;
}

export function cardReturnedKey(visitId: string) {
  return `card-returned:${visitId}`;
}

export function parseOutboundMode(value: unknown): OutboundMode | null {
  if (value === "SIMULATED" || value === "LIVE") {
    return value;
  }
  return null;
}

/**
 * Whether an existing row should be delivered again.
 * A succeeded event, a permanent failure, an exhausted attempt count,
 * or a retry that is not due yet is left untouched.
 */
export function decideOutboundDelivery(
  existing: OutboundAttemptState | null,
  now: Date,
): "create" | "deliver" | "skip" {
  if (!existing) {
    return "create";
  }
  if (existing.status === "SUCCEEDED") {
    return "skip";
  }
  if (!existing.retryable || existing.attemptCount >= OUTBOUND_MAX_ATTEMPTS) {
    return "skip";
  }
  if (existing.nextAttemptAt && existing.nextAttemptAt.getTime() > now.getTime()) {
    return "skip";
  }
  return "deliver";
}

export function applyDeliveryResult(input: {
  accepted: boolean;
  retryable: boolean;
  attemptCount: number;
  now: Date;
  deferred?: boolean;
}): {
  status: OutboundStatus;
  retryable: boolean;
  nextAttemptAt: Date | null;
  succeededAt: Date | null;
  attemptCount: number;
} {
  if (input.deferred) {
    return {
      status: "PENDING",
      retryable: true,
      nextAttemptAt: new Date(input.now.getTime() + OUTBOUND_DEPENDENCY_DELAY_MS),
      succeededAt: null,
      attemptCount: input.attemptCount,
    };
  }

  if (input.accepted) {
    return {
      status: "SUCCEEDED",
      retryable: false,
      nextAttemptAt: null,
      succeededAt: input.now,
      attemptCount: input.attemptCount,
    };
  }

  const canRetry = input.retryable && input.attemptCount < OUTBOUND_MAX_ATTEMPTS;
  if (!canRetry) {
    return {
      status: "FAILED",
      retryable: false,
      nextAttemptAt: null,
      succeededAt: null,
      attemptCount: input.attemptCount,
    };
  }

  const delay = OUTBOUND_RETRY_DELAYS_MS[input.attemptCount - 1] ?? OUTBOUND_RETRY_DELAYS_MS[0];
  return {
    status: "PENDING",
    retryable: true,
    nextAttemptAt: new Date(input.now.getTime() + delay),
    succeededAt: null,
    attemptCount: input.attemptCount,
  };
}

export function outboundEventLabel(eventType: OutboundEventType) {
  switch (eventType) {
    case "VISITOR_ADDED":
      return "Visitor added";
    case "VISITOR_UPDATED":
      return "Visitor updated";
    case "CHECK_IN":
      return "Check-in";
    case "CHECK_OUT":
      return "Check-out";
    case "CARD_ISSUED":
      return "Card issued";
    case "CARD_RETURNED":
      return "Card returned";
    default: {
      const unreachable: never = eventType;
      return unreachable;
    }
  }
}

export function outboundStatusLabel(status: OutboundStatus, mode?: OutboundMode, retrying?: boolean) {
  if (retrying && status === "PENDING") {
    return "Retrying";
  }
  switch (status) {
    case "SUCCEEDED":
      return mode === "SIMULATED" ? "Simulated success" : "Live success";
    case "FAILED":
      return "Failed";
    case "PENDING":
      return "Pending";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

export interface VisitorAdditionDependencyRecord {
  status: OutboundStatus;
  retryable: boolean;
  errorSummary?: string | null;
  response?: unknown;
}

/**
 * Card issuance needs a verified Odoo visitor id.
 * A stored id is authoritative and is used even when an older addition row failed.
 * A permanent failure is an Odoo rejection only when the addition was actually sent.
 * A row that was never sent stays a dependency wait and keeps its own message.
 */
export function decideCardVisitorDependency(input: {
  odooVisitorId: string | null;
  addition: VisitorAdditionDependencyRecord | null;
}):
  | { action: "deliver"; odooVisitorId: string | null }
  | { action: "block"; message: string }
  | { action: "defer"; message: string } {
  const verified = input.odooVisitorId?.trim() || null;
  if (verified) {
    return { action: "deliver", odooVisitorId: verified };
  }
  const addition = input.addition;
  if (!addition || addition.status === "SUCCEEDED") {
    return { action: "deliver", odooVisitorId: null };
  }
  if (addition.status === "FAILED" && !addition.retryable && additionWasSentToOdoo(addition.response)) {
    return {
      action: "block",
      message: "Visitor addition was not accepted by Odoo. Resolve the conflict before continuing.",
    };
  }
  if (addition.status === "FAILED" && !addition.retryable) {
    return {
      action: "defer",
      message:
        addition.errorSummary?.trim() ||
        "Visitor addition was not sent to Odoo. An Odoo visitor id is still required.",
    };
  }
  return {
    action: "defer",
    message: "Waiting for Odoo visitor id from the visitor addition.",
  };
}

function additionWasSentToOdoo(response: unknown): boolean {
  const body = responseBody(response);
  if (!body) {
    return true;
  }
  if (body.sent === false) {
    return false;
  }
  const error = typeof body.error === "string" ? body.error : "";
  if (error === "method_not_allowed" || error === "token_not_configured" || error === "delivery_error") {
    return false;
  }
  return true;
}

function responseBody(response: unknown): Record<string, unknown> | null {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return null;
  }
  const record = response as Record<string, unknown>;
  const nested = record.body;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }
  return record;
}

export function eventNeedsOdooVisitorId(eventType: OutboundEventType): boolean {
  return (
    eventType === "CHECK_IN" ||
    eventType === "CHECK_OUT" ||
    eventType === "CARD_ISSUED" ||
    eventType === "CARD_RETURNED" ||
    eventType === "VISITOR_UPDATED"
  );
}
