/**
 * Pure helpers for Odoo connectivity state (P10 offline resilience).
 * Distinguishes Odoo outage from Entriss/kiosk offline — never conflates them.
 */

export type OdooConnectivityState = "ONLINE" | "UNAVAILABLE" | "UNKNOWN";

export type ConnectivityIndicator =
  | "online"
  | "odoo_unavailable"
  | "operating_on_synchronized_data"
  | "pending_outbound"
  | "synchronization_resumed"
  | "reconciliation_failed";

/** Soft wait when LIVE delivery is deferred because Odoo is unreachable. */
export const OUTBOUND_CONNECTIVITY_DELAY_MS = 60_000;

/** How long a resilience worker may hold the exclusive lock. */
export const WORKER_LOCK_HOLD_MS = 90_000;

/** Probe / recovery backoff after consecutive failures (capped). */
export const WORKER_BACKOFF_MS = [30_000, 60_000, 120_000, 240_000, 300_000] as const;

export const ODOO_UNAVAILABLE_MESSAGE =
  "Odoo temporarily unavailable. Using last synchronized data.";

export function parseConnectivityState(value: unknown): OdooConnectivityState {
  if (value === "ONLINE" || value === "UNAVAILABLE" || value === "UNKNOWN") {
    return value;
  }
  return "UNKNOWN";
}

export function workerBackoffMs(failureStreak: number): number {
  const index = Math.max(0, Math.min(failureStreak, WORKER_BACKOFF_MS.length - 1));
  return WORKER_BACKOFF_MS[index] ?? WORKER_BACKOFF_MS[WORKER_BACKOFF_MS.length - 1];
}

export function connectivityHeadline(input: {
  state: OdooConnectivityState;
  pendingOutbound: number;
  lastRecoveryStatus: string | null;
  lastReachableAt: Date | null;
  lastSuccessfulInboundAt: Date | null;
}): {
  indicator: ConnectivityIndicator;
  label: string;
  detail: string;
  operatingOnCachedData: boolean;
} {
  const pending = input.pendingOutbound > 0;
  const cached =
    input.state === "UNAVAILABLE" ||
    (input.state === "UNKNOWN" && Boolean(input.lastSuccessfulInboundAt));

  if (input.state === "UNAVAILABLE") {
    return {
      indicator: pending ? "pending_outbound" : "odoo_unavailable",
      label: "Odoo unavailable",
      detail: pending
        ? `${ODOO_UNAVAILABLE_MESSAGE} ${input.pendingOutbound} outbound event(s) waiting.`
        : ODOO_UNAVAILABLE_MESSAGE,
      operatingOnCachedData: true,
    };
  }

  if (input.lastRecoveryStatus === "FAILED") {
    return {
      indicator: "reconciliation_failed",
      label: "Reconciliation failed",
      detail: "Automatic recovery did not finish. Review Integrations for diagnostics.",
      operatingOnCachedData: false,
    };
  }

  if (input.state === "ONLINE" && input.lastRecoveryStatus === "SUCCEEDED") {
    return {
      indicator: pending ? "pending_outbound" : "synchronization_resumed",
      label: pending ? "Online · pending outbound" : "Synchronization resumed",
      detail: pending
        ? `Odoo is reachable. ${input.pendingOutbound} outbound event(s) still pending.`
        : "Odoo is reachable. Queued changes and inbound sync may resume.",
      operatingOnCachedData: false,
    };
  }

  if (input.state === "ONLINE") {
    return {
      indicator: pending ? "pending_outbound" : "online",
      label: pending ? "Online · pending outbound" : "Online",
      detail: pending
        ? `Odoo is reachable. ${input.pendingOutbound} outbound event(s) pending.`
        : "Odoo connection is available.",
      operatingOnCachedData: false,
    };
  }

  if (cached) {
    return {
      indicator: "operating_on_synchronized_data",
      label: "Operating on synchronized data",
      detail: ODOO_UNAVAILABLE_MESSAGE,
      operatingOnCachedData: true,
    };
  }

  return {
    indicator: "operating_on_synchronized_data",
    label: "Connectivity unknown",
    detail: "Odoo has not been probed yet. Use Integrations to probe connectivity.",
    operatingOnCachedData: Boolean(input.lastSuccessfulInboundAt),
  };
}

export function formatConnectivityState(state: OdooConnectivityState): string {
  switch (state) {
    case "ONLINE":
      return "Online";
    case "UNAVAILABLE":
      return "Odoo unavailable";
    case "UNKNOWN":
      return "Unknown";
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

/** True when a delivery result should mark Odoo as unreachable without burning attempts. */
export function isConnectivityFailureResult(input: {
  accepted: boolean;
  retryable: boolean;
  statusCode: number;
  body?: Record<string, unknown> | null;
}): boolean {
  if (input.accepted) {
    return false;
  }
  if (!input.retryable) {
    return false;
  }
  const error =
    input.body && typeof input.body.error === "string" ? input.body.error : null;
  if (error === "delivery_error" || error === "NETWORK") {
    return true;
  }
  return (
    input.statusCode === 0 ||
    input.statusCode === 408 ||
    input.statusCode === 429 ||
    input.statusCode === 500 ||
    input.statusCode === 502 ||
    input.statusCode === 503 ||
    input.statusCode === 504
  );
}
