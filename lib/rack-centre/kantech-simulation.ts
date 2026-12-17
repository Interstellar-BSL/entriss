/**
 * Kantech access-control simulation.
 * This module never calls a network, a vendor API, or a hardware controller.
 * A simulated success does not grant or revoke physical access.
 */

export const KANTECH_EVENT_TYPE = "kantech.simulation";

export const KANTECH_PROVISION_MESSAGE =
  "Access provisioning simulated successfully. No physical access permissions were changed in Kantech.";

export const KANTECH_REVOKE_MESSAGE =
  "Access revocation simulated successfully. No physical Kantech permissions were changed.";

export const KANTECH_CARD_MESSAGE =
  "Access provisioning pending: No access card assigned.";

export type KantechOperation = "PROVISION_ACCESS" | "REVOKE_ACCESS";

export type KantechAccessState =
  | "not_provisioned"
  | "ready"
  | "simulated_active"
  | "simulated_revoked"
  | "expired"
  | "blocked";

export type KantechVisitStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "CHECKED_IN"
  | "CHECKED_OUT";

export type KantechVisitInput = {
  organizationId: string;
  visitId: string;
  visitorId: string;
  visitorName: string;
  status: KantechVisitStatus;
  checkedIn: boolean;
  checkedOut: boolean;
  hasRequest: boolean;
  requestApproved: boolean;
  reference: string | null;
  areas: string[];
  windowStart: string | null;
  windowEnd: string | null;
  cardNumber: string | null;
};

export type StoredKantechOperation = {
  operation: KantechOperation;
  status: "SIMULATED_SUCCESS" | "BLOCKED";
  correlationId: string;
  createdAt: string;
  message: string;
  idempotencyKey: string;
};

export type KantechSuccessResponse = {
  mode: "SIMULATED";
  operation: KantechOperation;
  status: "SIMULATED_SUCCESS";
  physicalAccessGranted: false;
  physicalAccessRevoked: false;
  correlationId: string;
  message: string;
};

export type KantechAssessment = {
  state: KantechAccessState;
  label: string;
  detail: string;
  canProvision: boolean;
  canRevoke: boolean;
  correlationId: string | null;
  lastOperation: "Provision" | "Revoke" | null;
  areas: string[];
};

export type KantechPlan =
  | {
      kind: "duplicate";
      response: KantechSuccessResponse;
      message: string;
    }
  | {
      kind: "blocked";
      message: string;
      state: KantechAccessState;
    }
  | {
      kind: "record";
      response: KantechSuccessResponse;
      record: StoredKantechOperation;
    };

const STATE_LABEL: Record<KantechAccessState, string> = {
  not_provisioned: "Not provisioned",
  ready: "Ready for simulation",
  simulated_active: "Simulated active",
  simulated_revoked: "Simulated revoked",
  expired: "Expired",
  blocked: "Blocked",
};

export function approvedAreasForSimulation(areas: readonly string[]): string[] {
  const seen = new Set<string>();
  const approved: string[] = [];
  for (const area of areas) {
    const text = area.trim();
    if (!text || seen.has(text)) {
      continue;
    }
    seen.add(text);
    approved.push(text);
  }
  return approved;
}

export function kantechIdempotencyKey(operation: KantechOperation, visitId: string) {
  return `kantech:${operation}:${visitId}`;
}

function parseTime(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function successOf(records: readonly StoredKantechOperation[], operation: KantechOperation) {
  return records.find((record) => record.operation === operation && record.status === "SIMULATED_SUCCESS") ?? null;
}

function latest(records: readonly StoredKantechOperation[]) {
  return [...records].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0] ?? null;
}

function windowExpired(input: KantechVisitInput, now: Date) {
  const end = parseTime(input.windowEnd);
  return end !== null && end <= now.getTime();
}

function provisionBlocker(input: KantechVisitInput, now: Date): string | null {
  if (!input.hasRequest) {
    return "Provisioning unavailable. This visit is not linked to an Odoo access request.";
  }
  if (!input.requestApproved) {
    return "Provisioning unavailable. The Odoo access request is not approved.";
  }
  if (!input.checkedIn) {
    if (input.checkedOut) {
      return "Provisioning unavailable. The visitor is already checked out.";
    }
    return "Provisioning unavailable. The visitor has not completed check-in.";
  }
  if (parseTime(input.windowStart) === null || parseTime(input.windowEnd) === null) {
    return "Provisioning unavailable. The approved access window is not available.";
  }
  if (windowExpired(input, now)) {
    return "Provisioning unavailable. The approved access window has expired.";
  }
  if (approvedAreasForSimulation(input.areas).length === 0) {
    return "Provisioning unavailable. Approved access areas are not recorded on this request.";
  }
  if (!input.cardNumber?.trim()) {
    return KANTECH_CARD_MESSAGE;
  }
  return null;
}

export function assessKantechVisit(
  input: KantechVisitInput,
  records: readonly StoredKantechOperation[],
  now: Date,
): KantechAssessment {
  const areas = approvedAreasForSimulation(input.areas);
  const provision = successOf(records, "PROVISION_ACCESS");
  const revoke = successOf(records, "REVOKE_ACCESS");
  const recent = latest(records);
  const lastOperation = recent
    ? recent.operation === "PROVISION_ACCESS"
      ? "Provision"
      : "Revoke"
    : null;
  const correlationId = (revoke ?? provision ?? recent)?.correlationId ?? null;

  if (revoke) {
    return {
      state: "simulated_revoked",
      label: STATE_LABEL.simulated_revoked,
      detail: KANTECH_REVOKE_MESSAGE,
      canProvision: false,
      canRevoke: false,
      correlationId: revoke.correlationId,
      lastOperation,
      areas,
    };
  }

  if (provision) {
    const expired = windowExpired(input, now);
    return {
      state: expired ? "expired" : "simulated_active",
      label: expired ? STATE_LABEL.expired : STATE_LABEL.simulated_active,
      detail: expired
        ? "The approved access window has ended. The simulated authorization is still recorded until revocation. No physical access is active."
        : "Simulated authorization is recorded. This is not physical access, and Kantech has not acknowledged it.",
      canProvision: false,
      canRevoke: input.checkedOut,
      correlationId: provision.correlationId,
      lastOperation,
      areas,
    };
  }

  const blocker = provisionBlocker(input, now);
  if (!blocker && input.checkedIn) {
    return {
      state: "ready",
      label: STATE_LABEL.ready,
      detail: "Checked in with an approved request, card, areas, and a valid access window. Simulation has not run.",
      canProvision: true,
      canRevoke: false,
      correlationId: null,
      lastOperation,
      areas,
    };
  }

  if (input.checkedOut) {
    return {
      state: "not_provisioned",
      label: STATE_LABEL.not_provisioned,
      detail: "No simulated authorization was created for this visit.",
      canProvision: false,
      canRevoke: false,
      correlationId: null,
      lastOperation,
      areas,
    };
  }

  const expired = blocker === "Provisioning unavailable. The approved access window has expired.";
  return {
    state: expired ? "expired" : "blocked",
    label: expired ? STATE_LABEL.expired : STATE_LABEL.blocked,
    detail: blocker ?? "Provisioning unavailable.",
    canProvision: false,
    canRevoke: false,
    correlationId: null,
    lastOperation,
    areas,
  };
}

function successResponse(
  operation: KantechOperation,
  correlationId: string,
): KantechSuccessResponse {
  return {
    mode: "SIMULATED",
    operation,
    status: "SIMULATED_SUCCESS",
    physicalAccessGranted: false,
    physicalAccessRevoked: false,
    correlationId,
    message: operation === "PROVISION_ACCESS" ? KANTECH_PROVISION_MESSAGE : KANTECH_REVOKE_MESSAGE,
  };
}

export type KantechStore = {
  findVisit(organizationId: string, visitId: string): Promise<KantechVisitInput | null>;
  listOperations(organizationId: string, visitId: string): Promise<StoredKantechOperation[]>;
  append(
    organizationId: string,
    visitId: string,
    record: StoredKantechOperation,
  ): Promise<void>;
};

export type KantechApplyResult = {
  ok: boolean;
  duplicate: boolean;
  message: string;
  state: KantechAccessState;
  response: KantechSuccessResponse | null;
};

export async function applyKantechSimulation(input: {
  organizationId: string;
  visitId: string;
  operation: KantechOperation;
  now: Date;
  correlationId: string;
  store: KantechStore;
}): Promise<KantechApplyResult> {
  const visit = await input.store.findVisit(input.organizationId, input.visitId);
  if (!visit || visit.organizationId !== input.organizationId) {
    return {
      ok: false,
      duplicate: false,
      message: "Visit was not found in this workspace.",
      state: "blocked",
      response: null,
    };
  }

  const records = await input.store.listOperations(input.organizationId, input.visitId);
  const plan = planKantechOperation({
    visit,
    records,
    operation: input.operation,
    now: input.now,
    correlationId: input.correlationId,
  });

  if (plan.kind === "duplicate") {
    return {
      ok: true,
      duplicate: true,
      message: plan.message,
      state: assessKantechVisit(visit, records, input.now).state,
      response: plan.response,
    };
  }

  if (plan.kind === "blocked") {
    return {
      ok: false,
      duplicate: false,
      message: plan.message,
      state: plan.state,
      response: null,
    };
  }

  await input.store.append(input.organizationId, input.visitId, plan.record);
  return {
    ok: true,
    duplicate: false,
    message: plan.response.message,
    state: input.operation === "PROVISION_ACCESS" ? "simulated_active" : "simulated_revoked",
    response: plan.response,
  };
}

export function planKantechOperation(input: {
  visit: KantechVisitInput;
  records: readonly StoredKantechOperation[];
  operation: KantechOperation;
  now: Date;
  correlationId: string;
}): KantechPlan {
  const assessment = assessKantechVisit(input.visit, input.records, input.now);
  const existing = successOf(input.records, input.operation);

  if (input.operation === "PROVISION_ACCESS" && existing) {
    return {
      kind: "duplicate",
      response: successResponse("PROVISION_ACCESS", existing.correlationId),
      message:
        "This visit already has a simulated provisioning record. No second record was created. No physical access permissions were changed in Kantech.",
    };
  }

  if (input.operation === "REVOKE_ACCESS" && existing) {
    return {
      kind: "duplicate",
      response: successResponse("REVOKE_ACCESS", existing.correlationId),
      message:
        "This visit already has a simulated revocation record. No second record was created. No physical Kantech permissions were changed.",
    };
  }

  if (input.operation === "PROVISION_ACCESS") {
    if (!assessment.canProvision) {
      return { kind: "blocked", message: assessment.detail, state: assessment.state };
    }
    const response = successResponse("PROVISION_ACCESS", input.correlationId);
    return {
      kind: "record",
      response,
      record: {
        operation: "PROVISION_ACCESS",
        status: "SIMULATED_SUCCESS",
        correlationId: input.correlationId,
        createdAt: input.now.toISOString(),
        message: response.message,
        idempotencyKey: kantechIdempotencyKey("PROVISION_ACCESS", input.visit.visitId),
      },
    };
  }

  if (!successOf(input.records, "PROVISION_ACCESS")) {
    return {
      kind: "blocked",
      state: assessment.state,
      message: "Revocation unavailable. No simulated authorization exists for this visit.",
    };
  }
  if (!input.visit.checkedOut) {
    return {
      kind: "blocked",
      state: assessment.state,
      message: "Revocation unavailable. The visitor has not completed checkout.",
    };
  }

  const response = successResponse("REVOKE_ACCESS", input.correlationId);
  return {
    kind: "record",
    response,
    record: {
      operation: "REVOKE_ACCESS",
      status: "SIMULATED_SUCCESS",
      correlationId: input.correlationId,
      createdAt: input.now.toISOString(),
      message: response.message,
      idempotencyKey: kantechIdempotencyKey("REVOKE_ACCESS", input.visit.visitId),
    },
  };
}
