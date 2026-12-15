import {
  base64UrlDecode,
  base64UrlEncode,
  getQrSigningSecret,
  signHmacSha256,
  verifyHmacSha256,
} from "@/lib/utils/crypto";

import { QRError } from "@/lib/server/errors/qr.errors";
import {
  QR_CLASSIC_SIG_LENGTH,
  QR_COMPACT_PREFIX,
  QR_COMPACT_SIG_LENGTH,
  QR_TOKEN_PREFIX,
  QR_TOKEN_VERSION,
} from "@/lib/shared/qr-token-format";

export {
  QR_CLASSIC_SIG_LENGTH,
  QR_COMPACT_PREFIX,
  QR_COMPACT_SIG_LENGTH,
  QR_TOKEN_PREFIX,
  QR_TOKEN_VERSION,
};

export interface VisitQRPayload {
  v: 1;
  visitId: string;
  /** Canonical tenant id (legacy field name). */
  organizationId: string;
  /** Alias for organizationId — included on newly issued tokens. */
  orgId?: string;
  branchId?: string;
  iat?: number;
  exp: number;
}

function compactSignMessage(visitId: string, organizationId: string): string {
  return `${QR_COMPACT_PREFIX}:${visitId}:${organizationId}`;
}

function verifyTruncatedHmac(
  message: string,
  signature: string,
  secret: string,
): boolean {
  if (signature.length !== QR_COMPACT_SIG_LENGTH) {
    return false;
  }
  const expected = signHmacSha256(message, secret).slice(0, QR_COMPACT_SIG_LENGTH);
  if (expected.length !== signature.length) {
    return false;
  }
  let mismatch = 0;
  for (let i = 0; i < expected.length; i += 1) {
    mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Issues scanner-safe compact tokens by default (fits CECON wedge limits).
 * Classic `entriss.v1.<json>.<sig43>` remains decodable for older QR images.
 */
export function encodeVisitQrToken(payload: VisitQRPayload): string {
  const organizationId = payload.organizationId || payload.orgId;
  if (!organizationId) {
    throw new QRError("QR_MALFORMED");
  }
  const message = compactSignMessage(payload.visitId, organizationId);
  const signature = signHmacSha256(message, getQrSigningSecret()).slice(
    0,
    QR_COMPACT_SIG_LENGTH,
  );
  return `${QR_COMPACT_PREFIX}.${payload.visitId}.${signature}`;
}

/** Classic long-form encoder retained for tests / migration tooling. */
export function encodeVisitQrTokenClassic(payload: VisitQRPayload): string {
  const body = base64UrlEncode(JSON.stringify(payload));
  const signature = signHmacSha256(body, getQrSigningSecret());
  return `${QR_TOKEN_PREFIX}.${body}.${signature}`;
}

export function isCompactVisitQrToken(token: string): boolean {
  return token.trim().startsWith(`${QR_COMPACT_PREFIX}.`);
}

export function isClassicVisitQrToken(token: string): boolean {
  return token.trim().startsWith(`${QR_TOKEN_PREFIX}.`);
}

function decodeCompactVisitQrToken(
  token: string,
  expectedOrganizationId?: string,
): VisitQRPayload {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== QR_COMPACT_PREFIX) {
    throw new QRError("QR_MALFORMED");
  }

  const [, visitId, signature] = parts;
  if (!visitId || !signature || signature.length !== QR_COMPACT_SIG_LENGTH) {
    throw new QRError("QR_MALFORMED");
  }

  if (!expectedOrganizationId) {
    throw new QRError("QR_MALFORMED");
  }

  const message = compactSignMessage(visitId, expectedOrganizationId);
  if (!verifyTruncatedHmac(message, signature, getQrSigningSecret())) {
    throw new QRError("QR_INVALID_SIGNATURE");
  }

  // Expiry is enforced from Visit.qrExpiresAt after token→visit resolution.
  const exp = Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;

  return {
    v: 1,
    visitId,
    organizationId: expectedOrganizationId,
    orgId: expectedOrganizationId,
    exp,
  };
}

function decodeClassicVisitQrToken(token: string): VisitQRPayload {
  const parts = token.split(".");

  if (parts.length !== 4 || parts[0] !== "entriss" || parts[1] !== QR_TOKEN_VERSION) {
    throw new QRError("QR_MALFORMED");
  }

  const [, , body, signature] = parts;

  if (!body || !signature) {
    throw new QRError("QR_MALFORMED");
  }

  if (signature.length !== QR_CLASSIC_SIG_LENGTH) {
    // Truncated mid-signature must not surface as invalid signature.
    throw new QRError("QR_MALFORMED");
  }

  if (!verifyHmacSha256(body, signature, getQrSigningSecret())) {
    throw new QRError("QR_INVALID_SIGNATURE");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(base64UrlDecode(body));
  } catch {
    throw new QRError("QR_MALFORMED");
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("v" in parsed) ||
    parsed.v !== 1 ||
    !("visitId" in parsed) ||
    typeof parsed.visitId !== "string" ||
    !("exp" in parsed) ||
    typeof parsed.exp !== "number"
  ) {
    throw new QRError("QR_MALFORMED");
  }

  const record = parsed as Record<string, unknown>;
  const organizationId =
    typeof record.organizationId === "string"
      ? record.organizationId
      : typeof record.orgId === "string"
        ? record.orgId
        : null;

  if (!organizationId) {
    throw new QRError("QR_MALFORMED");
  }

  return {
    v: 1,
    visitId: record.visitId as string,
    organizationId,
    orgId: typeof record.orgId === "string" ? record.orgId : organizationId,
    branchId: typeof record.branchId === "string" ? record.branchId : undefined,
    iat: typeof record.iat === "number" ? record.iat : undefined,
    exp: record.exp as number,
  };
}

export function decodeVisitQrToken(
  token: string,
  expectedOrganizationId?: string,
): VisitQRPayload {
  const trimmed = token.trim();

  if (isCompactVisitQrToken(trimmed)) {
    return decodeCompactVisitQrToken(trimmed, expectedOrganizationId);
  }

  return decodeClassicVisitQrToken(trimmed);
}

export function resolvePayloadOrganizationId(payload: VisitQRPayload): string {
  return payload.organizationId || payload.orgId || "";
}
