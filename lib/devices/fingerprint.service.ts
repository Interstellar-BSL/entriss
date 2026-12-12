import { writeAuditLog } from "@/lib/audit/logger";
import {
  getBiometricEnrollment,
  saveBiometricEnrollment,
} from "@/lib/devices/biometric-store";
import { enrollmentLabel } from "@/lib/devices/enrollment-label";
import {
  resolveFingerprintDeviceConfig,
} from "@/lib/devices/config";
import type { DigitalPersonaHostSignals } from "@/lib/devices/fingerprint/adapters/digitalpersona.adapter";
import { signalsFromProbe } from "@/lib/devices/fingerprint-signals";
import {
  createFingerprintAdapter,
  isFingerprintProviderSupported,
} from "@/lib/devices/fingerprint/registry";
import type {
  BiometricEnrollmentRecord,
  FingerprintEnrollResult,
  FingerprintVerifyResult,
} from "@/lib/devices/types";
import { probeWindowsDevices } from "@/lib/devices/windows-probe";
import { prisma } from "@/lib/db/client";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

async function loadVisitorInOrg(organizationId: string, visitorId: string) {
  return prisma.visitor.findFirst({
    where: { id: visitorId, organizationId, deletedAt: null },
    select: { id: true, firstName: true, lastName: true },
  });
}

async function loadVisitInOrg(organizationId: string, visitId: string | null) {
  if (!visitId) {
    return null;
  }
  return prisma.visit.findFirst({
    where: { id: visitId, organizationId },
    select: { id: true, visitorId: true },
  });
}

export async function getVisitorFingerprintStatus(
  ctx: TenantContext,
  visitorId: string,
) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);

  const visitor = await loadVisitorInOrg(ctx.organizationId, visitorId);
  if (!visitor) {
    throw new Error("Visitor not found");
  }

  const org = await prisma.organization.findFirst({
    where: { id: ctx.organizationId },
    select: { settings: true },
  });
  const config = resolveFingerprintDeviceConfig(org?.settings);
  const probe = await probeWindowsDevices();
  const enrollment = await getBiometricEnrollment(ctx.organizationId, visitorId);

  let readerReady = false;
  let deviceMessage = "Fingerprint provider not configured";
  if (config.enabled && isFingerprintProviderSupported(config.provider)) {
    const adapter = createFingerprintAdapter(
      config.provider,
      signalsFromProbe(probe),
    );
    const status = await adapter.getStatus();
    readerReady = status.availability === "available";
    deviceMessage = status.message;
  } else if (!isFingerprintProviderSupported(config.provider)) {
    deviceMessage = `Unsupported fingerprint provider: ${config.provider}`;
  }

  const label = enrollmentLabel(enrollment, readerReady || Boolean(enrollment));
  return {
    visitorId,
    label,
    enrollment,
    provider: config.provider,
    deviceMessage,
    templatesPortable: false,
  };
}

export async function enrollVisitorFingerprint(
  ctx: TenantContext,
  input: {
    visitorId: string;
    visitId?: string | null;
    consentConfirmed: boolean;
    clientSignals?: DigitalPersonaHostSignals;
  },
): Promise<{ result: FingerprintEnrollResult; enrollment: BiometricEnrollmentRecord | null }> {
  requirePermission(ctx, PERMISSIONS.VISIT_CHECK_IN);
  await assertRackCentreEnabled(ctx);

  const visitor = await loadVisitorInOrg(ctx.organizationId, input.visitorId);
  if (!visitor) {
    return {
      result: {
        ok: false,
        code: "unauthorized",
        message: "Visitor not found in this organization",
        provider: "unknown",
      },
      enrollment: null,
    };
  }

  const visit = await loadVisitInOrg(ctx.organizationId, input.visitId ?? null);
  if (visit && visit.visitorId !== visitor.id) {
    return {
      result: {
        ok: false,
        code: "unauthorized",
        message: "Visit does not belong to this visitor",
        provider: "unknown",
      },
      enrollment: null,
    };
  }

  if (!input.consentConfirmed) {
    return {
      result: {
        ok: false,
        code: "consent_required",
        message: "Biometric consent is required before enrollment",
        provider: "unknown",
      },
      enrollment: null,
    };
  }

  const org = await prisma.organization.findFirst({
    where: { id: ctx.organizationId },
    select: { settings: true },
  });
  const config = resolveFingerprintDeviceConfig(org?.settings);
  if (!config.enabled) {
    return {
      result: {
        ok: false,
        code: "unsupported_reader",
        message: "Fingerprint enrollment is disabled for this organization",
        provider: config.provider,
      },
      enrollment: null,
    };
  }
  if (!isFingerprintProviderSupported(config.provider)) {
    return {
      result: {
        ok: false,
        code: "unsupported_reader",
        message: `No adapter registered for provider ${config.provider}`,
        provider: config.provider,
      },
      enrollment: null,
    };
  }

  const probe = await probeWindowsDevices();
  const adapter = createFingerprintAdapter(
    config.provider,
    signalsFromProbe(probe, input.clientSignals),
  );
  await adapter.initialize();
  const result = await adapter.enroll({
    visitorId: visitor.id,
    visitId: visit?.id ?? null,
    consentConfirmed: true,
  });

  let enrollment: BiometricEnrollmentRecord | null = null;
  if (result.ok && result.enrollmentRef) {
    enrollment = await saveBiometricEnrollment(ctx.organizationId, {
      visitorId: visitor.id,
      provider: result.provider,
      enrollmentRef: result.enrollmentRef,
      status: "enrolled",
      consentAt: new Date().toISOString(),
      enrolledAt: new Date().toISOString(),
      visitId: visit?.id ?? null,
      quality: result.quality ?? null,
    });
  }

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: result.ok ? "fingerprint.enroll.succeeded" : "fingerprint.enroll.failed",
    resourceType: "visitor",
    resourceId: visitor.id,
    metadata: {
      visitId: visit?.id ?? null,
      provider: result.provider,
      code: result.code,
      message: result.message,
      enrollmentStored: Boolean(enrollment),
    },
  });

  return { result, enrollment };
}

export async function verifyVisitorFingerprint(
  ctx: TenantContext,
  input: {
    visitorId: string;
    visitId?: string | null;
    clientSignals?: DigitalPersonaHostSignals;
  },
): Promise<{ result: FingerprintVerifyResult }> {
  requirePermission(ctx, PERMISSIONS.VISIT_CHECK_IN);
  await assertRackCentreEnabled(ctx);

  const visitor = await loadVisitorInOrg(ctx.organizationId, input.visitorId);
  if (!visitor) {
    return {
      result: {
        ok: false,
        code: "unauthorized",
        message: "Visitor not found in this organization",
        matched: false,
        provider: "unknown",
      },
    };
  }

  const enrollment = await getBiometricEnrollment(ctx.organizationId, visitor.id);
  if (!enrollment) {
    return {
      result: {
        ok: false,
        code: "enrollment_missing",
        message: "Visitor has no confirmed fingerprint enrollment",
        matched: false,
        provider: "unknown",
      },
    };
  }

  const org = await prisma.organization.findFirst({
    where: { id: ctx.organizationId },
    select: { settings: true },
  });
  const config = resolveFingerprintDeviceConfig(org?.settings);
  if (!isFingerprintProviderSupported(config.provider)) {
    return {
      result: {
        ok: false,
        code: "unsupported_reader",
        message: `No adapter registered for provider ${config.provider}`,
        matched: false,
        provider: config.provider,
      },
    };
  }

  if (enrollment.provider !== config.provider) {
    return {
      result: {
        ok: false,
        code: "enrollment_missing",
        message:
          "Enrollment was created with a different fingerprint provider. Re-enrollment is required after provider changes — templates are not portable.",
        matched: false,
        provider: config.provider,
      },
    };
  }

  const probe = await probeWindowsDevices();
  const adapter = createFingerprintAdapter(
    config.provider,
    signalsFromProbe(probe, input.clientSignals),
  );
  await adapter.initialize();
  const result = await adapter.verify({
    visitorId: visitor.id,
    visitId: input.visitId ?? null,
    enrollmentRef: enrollment.enrollmentRef,
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: result.matched ? "fingerprint.verify.matched" : "fingerprint.verify.failed",
    resourceType: "visitor",
    resourceId: visitor.id,
    metadata: {
      visitId: input.visitId ?? null,
      provider: result.provider,
      code: result.code,
      message: result.message,
      matched: result.matched,
    },
  });

  return { result };
}
