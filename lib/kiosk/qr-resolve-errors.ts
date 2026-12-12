import { ApiError } from "@/lib/api/client";

export type QrVisitorError = {
  code: string;
  title: string;
  message: string;
  recovery: string;
};

const KNOWN: Record<string, Omit<QrVisitorError, "code">> = {
  INCOMPLETE_SCAN: {
    title: "Incomplete scan",
    message: "The visit code was cut off before it finished reading.",
    recovery: "Hold the code steady and scan again, or use Find My Visit.",
  },
  QR_MALFORMED: {
    title: "Invalid QR format",
    message: "This code is not a valid Entriss visit QR.",
    recovery: "Use the arrival QR from your email, or Find My Visit.",
  },
  QR_INVALID_SIGNATURE: {
    title: "Invalid QR signature",
    message:
      "This visit code could not be verified on this kiosk. It may have been issued in a different environment.",
    recovery:
      "Scan on the same site that sent the QR (or regenerate the QR here), or use Find My Visit.",
  },
  QR_EXPIRED: {
    title: "Expired QR",
    message: "This visit QR has expired.",
    recovery: "Ask reception to resend your arrival QR, or use Find My Visit.",
  },
  QR_REVOKED: {
    title: "Revoked QR",
    message: "This visit QR has been replaced or revoked.",
    recovery: "Use the latest arrival QR from your email, or Find My Visit.",
  },
  QR_TENANT_MISMATCH: {
    title: "Wrong organization",
    message: "This visit QR belongs to a different site.",
    recovery: "Use the QR for this location, or see the reception officer.",
  },
  VISIT_NOT_FOUND: {
    title: "Visit not found",
    message: "No visit matched this QR on this system.",
    recovery: "Use Find My Visit, or see the reception officer.",
  },
  NETWORK: {
    title: "Network failure",
    message: "The kiosk could not reach the server to resolve your QR.",
    recovery: "Check the connection and try again, or use Find My Visit.",
  },
  TIMEOUT: {
    title: "Request timed out",
    message: "Resolving your visit took too long.",
    recovery: "Try scanning again, or use Find My Visit.",
  },
};

/** Permanent verification failures — do not retry. */
export const NON_RETRYABLE_QR_CODES = new Set([
  "QR_MALFORMED",
  "QR_INVALID_SIGNATURE",
  "QR_EXPIRED",
  "QR_REVOKED",
  "QR_TENANT_MISMATCH",
  "VISIT_NOT_FOUND",
  "INCOMPLETE_SCAN",
]);

export function mapQrResolveError(error: unknown): QrVisitorError {
  if (error instanceof ApiError) {
    const known = KNOWN[error.code];
    if (known) {
      return { code: error.code, ...known };
    }
    if (error.status === 0 || error.status >= 500) {
      return { code: "NETWORK", ...KNOWN.NETWORK };
    }
    if (error.status === 404) {
      return { code: "VISIT_NOT_FOUND", ...KNOWN.VISIT_NOT_FOUND };
    }
    return {
      code: error.code || "UNKNOWN",
      title: "QR could not be resolved",
      message: error.message || KNOWN.QR_MALFORMED.message,
      recovery: "Try again or use Find My Visit.",
    };
  }

  if (error instanceof TypeError) {
    return { code: "NETWORK", ...KNOWN.NETWORK };
  }

  return {
    code: "UNKNOWN",
    title: "QR could not be resolved",
    message: "This visit could not be found.",
    recovery: "Try again or use Find My Visit.",
  };
}

export function formatQrVisitorError(error: QrVisitorError): { title: string; message: string } {
  return {
    title: error.title,
    message: `${error.message} ${error.recovery}`.trim(),
  };
}

export function mapIncompleteScanError(message?: string): QrVisitorError {
  return {
    code: "INCOMPLETE_SCAN",
    ...KNOWN.INCOMPLETE_SCAN,
    message: message?.trim() || KNOWN.INCOMPLETE_SCAN.message,
  };
}
