export const IDENTITY_PROVIDER = "Prembly";

export const IDENTITY_QR_MESSAGE =
  "Identity verification is required before a visit QR can be issued.";

export const PREMBLY_NIN_BASIC_PATH = "/api/v1/verification/api/nin_basic/";

export const PREMBLY_BASE_URL = "https://api.prembly.com";

export type IdentityVerificationStatus =
  | "NOT_STARTED"
  | "PENDING"
  | "VERIFIED"
  | "FAILED"
  | "MANUAL_REVIEW";

export type IdentityStatusLabel =
  | "Not started"
  | "Pending"
  | "Verified"
  | "Failed"
  | "Manual review";

export type PremblyTransport = "completed" | "timeout" | "outage" | "unexpected";

export interface PremblyOutcomeInput {
  httpStatus: number;
  responseCode: string | null;
  verificationStatus: string | null;
  reference: string | null;
  transport?: PremblyTransport;
}

export interface PremblyVerifiedName {
  firstName: string;
  lastName: string;
}

export function readPremblyVerifiedName(
  body: unknown,
): PremblyVerifiedName | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }

  const record = body as Record<string, unknown>;

  if (!record.data || typeof record.data !== "object" ||
      Array.isArray(record.data)) {
    return null;
  }

  const data = record.data as Record<string, unknown>;

  const firstName =
    typeof data.firstname === "string"
      ? data.firstname.trim()
      : "";

  const lastName =
    typeof data.surname === "string"
      ? data.surname.trim()
      : "";

  if (!firstName || !lastName) {
    return null;
  }

  return { firstName, lastName };
}

export function verifiedNameMatchesVisitor(
  verified: PremblyVerifiedName | null,
  visitor: { firstName: string; lastName: string },
): boolean {
  if (!verified) return false;

  const normalize = (value: string) =>
    value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

  return (
    normalize(verified.firstName) === normalize(visitor.firstName) &&
    normalize(verified.lastName) === normalize(visitor.lastName)
  );
}

export function identityStatusLabel(status: IdentityVerificationStatus): IdentityStatusLabel {
  switch (status) {
    case "NOT_STARTED":
      return "Not started";
    case "PENDING":
      return "Pending";
    case "VERIFIED":
      return "Verified";
    case "FAILED":
      return "Failed";
    case "MANUAL_REVIEW":
      return "Manual review";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

export function identityAllowsQr(input: {
  required: boolean;
  status: IdentityVerificationStatus;
}) {
  if (!input.required) {
    return true;
  }
  return input.status === "VERIFIED";
}

export const IDENTITY_CHECK_IN_MESSAGE =
  "Identity verification must be completed before check-in.";

/** Matches reception/kiosk gates: Failed and Manual review always block; required needs Verified. */
export function identityAllowsCheckIn(input: {
  required: boolean;
  status: IdentityVerificationStatus | null | undefined;
}) {
  const status = input.status ?? "NOT_STARTED";
  if (status === "FAILED" || status === "MANUAL_REVIEW") {
    return false;
  }
  if (!input.required) {
    return true;
  }
  return status === "VERIFIED";
}

/** Eleven digits only. The value is used for the provider call and then discarded. */
export function isNinShape(value: string) {
  return /^\d{11}$/.test(value);
}

/**
 * Reads the outcome fields from a Prembly body.
 * The identity record, photo, and number are ignored.
 */
export function readPremblyOutcome(body: unknown): Omit<PremblyOutcomeInput, "httpStatus"> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { responseCode: null, verificationStatus: null, reference: null };
  }
  const record = body as Record<string, unknown>;
  const verification =
    record.verification && typeof record.verification === "object" && !Array.isArray(record.verification)
      ? (record.verification as Record<string, unknown>)
      : {};
  const reference =
    typeof verification.reference === "string" && verification.reference.trim()
      ? verification.reference.trim().slice(0, 80)
      : typeof verification.verification_id === "string" && verification.verification_id.trim()
        ? verification.verification_id.trim().slice(0, 80)
        : null;
  return {
    responseCode: typeof record.response_code === "string" ? record.response_code.slice(0, 8) : null,
    verificationStatus:
      typeof verification.status === "string" ? verification.status.slice(0, 40) : null,
    reference,
  };
}

export function mapPremblyOutcome(input: PremblyOutcomeInput): {
  status: Exclude<IdentityVerificationStatus, "NOT_STARTED">;
  reference: string | null;
  responseCode: string | null;
} {
  const code = input.responseCode;
  const providerStatus = (input.verificationStatus ?? "").toUpperCase();
  const transport = input.transport ?? "completed";
  const reference = input.reference;
  const responseCode = code;

  if (transport === "timeout" || transport === "outage") {
    return { status: "MANUAL_REVIEW", reference, responseCode };
  }
  if (code === "00" || providerStatus === "VERIFIED") {
    return { status: "VERIFIED", reference, responseCode };
  }
  if (code === "01" || providerStatus === "NOT-VERIFIED" || providerStatus === "NOT_VERIFIED") {
    return { status: "FAILED", reference, responseCode };
  }
  if (
    code === "02" ||
    code === "03" ||
    code === "04" ||
    code === "99" ||
    input.httpStatus === 429 ||
    input.httpStatus >= 500
  ) {
    return { status: "MANUAL_REVIEW", reference, responseCode };
  }
  if (providerStatus === "PENDING") {
    return { status: "PENDING", reference, responseCode };
  }
  if (code === "05" || input.httpStatus === 400) {
    return { status: "FAILED", reference, responseCode };
  }
  return { status: "MANUAL_REVIEW", reference, responseCode };
}

export function identityAuditMetadata(input: {
  status: IdentityVerificationStatus;
  reference: string | null;
  responseCode: string | null;
}) {
  return {
    provider: IDENTITY_PROVIDER,
    status: input.status,
    reference: input.reference,
    responseCode: input.responseCode,
  };
}

export function identityResultMessage(status: IdentityVerificationStatus) {
  switch (status) {
    case "VERIFIED":
      return "Prembly verified this identity. The identity number was not stored.";
    case "FAILED":
      return "The identity check did not succeed. You can try again. The identity number was not stored.";
    case "PENDING":
      return "The identity check is awaiting a result. The identity number was not stored.";
    case "MANUAL_REVIEW":
      return "This check needs a manual review. The identity number was not stored.";
    case "NOT_STARTED":
      return "Identity verification has not started.";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}
