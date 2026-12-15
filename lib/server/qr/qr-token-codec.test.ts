import assert from "node:assert/strict";
import test from "node:test";

import { QRError } from "@/lib/server/errors/qr.errors";
import {
  decodeVisitQrToken,
  encodeVisitQrToken,
  encodeVisitQrTokenClassic,
  QR_COMPACT_PREFIX,
  QR_COMPACT_SIG_LENGTH,
  type VisitQRPayload,
} from "@/lib/server/qr/qr-token-codec";
import { verifyVisitQR } from "@/lib/server/qr/verifyVisitQR";

const basePayload: VisitQRPayload = {
  v: 1,
  visitId: "visit_test_1_abcdefghij",
  organizationId: "org_test_1",
  orgId: "org_test_1",
  branchId: "branch_test_1",
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
};

function withSecret<T>(secret: string, run: () => T): T {
  const previousQr = process.env.QR_SIGNING_SECRET;
  process.env.QR_SIGNING_SECRET = secret;
  try {
    return run();
  } finally {
    if (previousQr === undefined) {
      delete process.env.QR_SIGNING_SECRET;
    } else {
      process.env.QR_SIGNING_SECRET = previousQr;
    }
  }
}

test("valid compact QR round-trips for check-in style verify", () => {
  withSecret("unit-test-secret-alpha", () => {
    const token = encodeVisitQrToken(basePayload);
    assert.ok(token.startsWith(`${QR_COMPACT_PREFIX}.`));
    assert.ok(token.length <= 42, `token length ${token.length} exceeds CECON capture`);
    const parts = token.split(".");
    assert.equal(parts.length, 3);
    assert.equal(parts[2].length, QR_COMPACT_SIG_LENGTH);

    const decoded = decodeVisitQrToken(token, basePayload.organizationId);
    assert.equal(decoded.visitId, basePayload.visitId);
    assert.equal(decoded.organizationId, basePayload.organizationId);

    const verified = verifyVisitQR(token, basePayload.organizationId);
    assert.equal(verified.visitId, basePayload.visitId);
  });
});

test("valid classic QR still verifies (legacy images)", () => {
  withSecret("unit-test-secret-alpha", () => {
    const token = encodeVisitQrTokenClassic(basePayload);
    assert.match(token, /^entriss\.v1\./);
    const decoded = decodeVisitQrToken(token);
    assert.equal(decoded.visitId, basePayload.visitId);
    const verified = verifyVisitQR(token, basePayload.organizationId);
    assert.equal(verified.visitId, basePayload.visitId);
  });
});

test("invalid signature is rejected", () => {
  const token = withSecret("unit-test-secret-alpha", () => encodeVisitQrToken(basePayload));
  assert.throws(
    () => withSecret("unit-test-secret-beta", () => decodeVisitQrToken(token, basePayload.organizationId)),
    (error: unknown) => error instanceof QRError && error.qrCode === "QR_INVALID_SIGNATURE",
  );
});

test("different signing secrets cannot verify each other's tokens (cross-environment)", () => {
  const produced = withSecret("production-like-secret", () => encodeVisitQrToken(basePayload));
  assert.throws(
    () =>
      withSecret("localhost-like-secret", () =>
        decodeVisitQrToken(produced, basePayload.organizationId),
      ),
    (error: unknown) => error instanceof QRError && error.qrCode === "QR_INVALID_SIGNATURE",
  );
});

test("wrong organization fails compact signature (not unsigned accept)", () => {
  withSecret("unit-test-secret-alpha", () => {
    const token = encodeVisitQrToken(basePayload);
    assert.throws(
      () => decodeVisitQrToken(token, "other-org"),
      (error: unknown) => error instanceof QRError && error.qrCode === "QR_INVALID_SIGNATURE",
    );
  });
});

test("malformed tokens are rejected", () => {
  withSecret("unit-test-secret-alpha", () => {
    assert.throws(
      () => decodeVisitQrToken("not-a-token"),
      (error: unknown) => error instanceof QRError && error.qrCode === "QR_MALFORMED",
    );
    assert.throws(
      () => decodeVisitQrToken("entriss.v1.onlythree"),
      (error: unknown) => error instanceof QRError && error.qrCode === "QR_MALFORMED",
    );
    assert.throws(
      () => decodeVisitQrToken("ev1.visitonly"),
      (error: unknown) => error instanceof QRError && error.qrCode === "QR_MALFORMED",
    );
  });
});

test("truncated classic signature is malformed not invalid-signature", () => {
  withSecret("unit-test-secret-alpha", () => {
    const full = encodeVisitQrTokenClassic(basePayload);
    const truncated = full.slice(0, full.length - 5);
    assert.throws(
      () => decodeVisitQrToken(truncated),
      (error: unknown) => error instanceof QRError && error.qrCode === "QR_MALFORMED",
    );
  });
});

test("token normalization trims whitespace before verify", () => {
  withSecret("unit-test-secret-alpha", () => {
    const token = encodeVisitQrToken(basePayload);
    const decoded = decodeVisitQrToken(`  ${token}  `, basePayload.organizationId);
    assert.equal(decoded.visitId, basePayload.visitId);
  });
});
