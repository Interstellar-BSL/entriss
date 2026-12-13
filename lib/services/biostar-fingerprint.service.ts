import { writeAuditLog } from "@/lib/audit/logger";
import {
  getBiometricEnrollment,
  saveBiometricEnrollment,
} from "@/lib/devices/biometric-store";
import type { BiometricEnrollmentRecord } from "@/lib/devices/types";
import { createBioStarClient } from "@/lib/integrations/biostar/biostar-client";
import {
  isBioStarLiveEnabled,
} from "@/lib/integrations/biostar/biostar-config";
import { BioStarApiError } from "@/lib/integrations/biostar/biostar-errors";
import { getBioStarLink } from "@/lib/integrations/biostar/biostar-store";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { ensureBioStarUser } from "@/lib/services/biostar-sync.service";
import { ServiceError } from "@/lib/services/errors";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import { prisma } from "@/lib/db/client";

export const BIOSTAR_FP_PROVIDER = "suprema-biostar";

export type BioStarFingerprintBlockerCode =
  | "BIOSTAR_NOT_LIVE"
  | "HID_INTERMEDIATE_NOT_BIOSTAR_TEMPLATE"
  | "FINGERJET_SDK_NOT_INSTALLED"
  | "NO_DOCUMENTED_HID_TO_BIOSTAR_CONVERSION"
  | "NO_BIOSTAR_FINGERPRINT_DEVICE"
  | "CONSENT_REQUIRED"
  | "VISITOR_NOT_FOUND"
  | "LINK_MISSING";

export type BioStarFingerprintPathAssessment = {
  supportedDirectHidToBioStar: false;
  canEnrollViaBioStarDevice: boolean;
  biostarDeviceCount: number;
  fingerprintTemplateCount: number | null;
  blockers: Array<{ code: BioStarFingerprintBlockerCode; message: string }>;
  shortestSupportedAlternative: string;
};

/**
 * Assess whether HID DP4500 → BioStar enrollment is supported on this lab.
 * Never invents a conversion path from Intermediate samples or dpfj.dll presence.
 */
export async function assessBioStarFingerprintEnrollmentPath(
  ctx: TenantContext,
  input?: { visitorId?: string },
): Promise<BioStarFingerprintPathAssessment> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);

  const blockers: BioStarFingerprintPathAssessment["blockers"] = [
    {
      code: "HID_INTERMEDIATE_NOT_BIOSTAR_TEMPLATE",
      message:
        "HID WebSDK SampleFormat.Intermediate is a capture sample, not a BioStar enrollment template.",
    },
    {
      code: "FINGERJET_SDK_NOT_INSTALLED",
      message:
        "dpfj.dll may exist on Windows, but the U.are.U FingerJet developer SDK (headers, licensed API usage, enrollment FMD tooling) is not integrated into Entriss. Presence of a DLL alone is not a supported enrollment interface. ADC DPFPEngineDP.dll is not a documented BioStar template exporter.",
    },
    {
      code: "NO_DOCUMENTED_HID_TO_BIOSTAR_CONVERSION",
      message:
        "No licensed, documented HID/FingerJet → BioStar 384-byte template conversion is available for this POC. Suprema requires Base64 templates that decode to exactly 384 bytes and directs ISO/ANSI import questions to Suprema consultation. Truncating or padding FMDs is forbidden.",
    },
  ];

  let biostarDeviceCount = 0;
  let fingerprintTemplateCount: number | null = null;
  let canEnrollViaBioStarDevice = false;

  if (!isBioStarLiveEnabled()) {
    blockers.unshift({
      code: "BIOSTAR_NOT_LIVE",
      message: "BioStar live mode is not enabled or credentials are incomplete.",
    });
  } else {
    try {
      const client = createBioStarClient();
      const devices = await client.listDevices({ limit: 50, offset: 0 });
      biostarDeviceCount = devices.length;
      // status 1 = connected per Suprema device docs
      const connected = devices.filter((d) => d.status === 1 || d.status === null);
      canEnrollViaBioStarDevice = connected.length > 0 || devices.length > 0;
      if (!canEnrollViaBioStarDevice) {
        blockers.push({
          code: "NO_BIOSTAR_FINGERPRINT_DEVICE",
          message:
            "BioStar device directory is empty. Supported enrollment requires a Suprema-managed scanner via POST /api/devices/{id}/scan_fingerprint.",
        });
      }
      if (input?.visitorId) {
        const link = await getBioStarLink(ctx.organizationId, input.visitorId);
        if (link?.biostarUserId) {
          const user = await client.getUser(link.biostarUserId);
          fingerprintTemplateCount = user?.fingerprintTemplateCount ?? 0;
        }
      }
    } catch (error) {
      blockers.push({
        code: "BIOSTAR_NOT_LIVE",
        message:
          error instanceof Error
            ? error.message
            : "BioStar fingerprint path assessment failed",
      });
      canEnrollViaBioStarDevice = false;
    }
  }

  return {
    supportedDirectHidToBioStar: false,
    canEnrollViaBioStarDevice,
    biostarDeviceCount,
    fingerprintTemplateCount,
    blockers,
    shortestSupportedAlternative:
      "Add a Suprema BioStar-managed fingerprint device to the local lab, then enroll with scan_fingerprint → identify_finger → verify_fingerprint → PUT user fingerprint_templates. Keep HID DP4500 for capture diagnostics only until a licensed conversion exists.",
  };
}

export type EnrollBioStarFingerprintResult = {
  ok: boolean;
  code: string;
  message: string;
  enrollment: BiometricEnrollmentRecord | null;
  biostarUserId: string | null;
  fingerprintTemplateCount: number | null;
  alreadyEnrolled: boolean;
};

/**
 * Enroll fingerprint into BioStar using a Suprema-managed device only.
 * Refuses HID Intermediate samples and any invented template conversion.
 */
export async function enrollVisitorFingerprintIntoBioStar(
  ctx: TenantContext,
  input: {
    visitorId: string;
    visitId: string;
    consentConfirmed: boolean;
    /** Optional BioStar device id; defaults to first listed device. */
    deviceId?: string;
  },
): Promise<EnrollBioStarFingerprintResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);

  if (!input.consentConfirmed) {
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_FINGERPRINT_ENROLL_FAILED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: { reason: "CONSENT_REQUIRED", visitId: input.visitId },
    });
    return {
      ok: false,
      code: "consent_required",
      message: "Explicit biometric consent is required before BioStar enrollment",
      enrollment: null,
      biostarUserId: null,
      fingerprintTemplateCount: null,
      alreadyEnrolled: false,
    };
  }

  if (!isBioStarLiveEnabled()) {
    return failEnroll(ctx, input, "BIOSTAR_NOT_LIVE", "BioStar live mode is not enabled");
  }

  const assessment = await assessBioStarFingerprintEnrollmentPath(ctx, {
    visitorId: input.visitorId,
  });

  const existing = await getBiometricEnrollment(ctx.organizationId, input.visitorId);
  if (
    existing?.provider === BIOSTAR_FP_PROVIDER &&
    existing.status === "enrolled" &&
    (assessment.fingerprintTemplateCount ?? 0) > 0
  ) {
    return {
      ok: true,
      code: "already_enrolled",
      message: "Visitor already has confirmed BioStar fingerprint enrollment",
      enrollment: existing,
      biostarUserId: existing.enrollmentRef,
      fingerprintTemplateCount: assessment.fingerprintTemplateCount,
      alreadyEnrolled: true,
    };
  }

  if (!assessment.canEnrollViaBioStarDevice) {
    return failEnroll(
      ctx,
      input,
      "NO_BIOSTAR_FINGERPRINT_DEVICE",
      assessment.shortestSupportedAlternative,
      {
        blockers: assessment.blockers.map((b) => b.code),
        hidCapturePreserved: true,
        inventedConversion: false,
      },
    );
  }

  const visitor = await prisma.visitor.findFirst({
    where: {
      id: input.visitorId,
      organizationId: ctx.organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (!visitor) {
    throw new ServiceError("VISITOR_NOT_FOUND", "Visitor not found");
  }

  try {
    const ensure = await ensureBioStarUser(ctx, {
      visitorId: input.visitorId,
      visitId: input.visitId,
    });
    const client = createBioStarClient();
    const devices = await client.listDevices({ limit: 50, offset: 0 });
    const device =
      (input.deviceId
        ? devices.find((d) => d.id === input.deviceId)
        : null) ?? devices[0];
    if (!device) {
      return failEnroll(
        ctx,
        input,
        "NO_BIOSTAR_FINGERPRINT_DEVICE",
        "No BioStar fingerprint device available for scan_fingerprint",
      );
    }

    // Suprema documented path — templates never leave this process into Entriss storage.
    const scan1 = await client.scanFingerprint(device.id);
    const identify = await client.identifyFinger(scan1.template0Base64);
    if (identify.duplicate && identify.matchedUserId !== ensure.biostarUserId) {
      return failEnroll(
        ctx,
        input,
        "DUPLICATE_FINGERPRINT",
        "Fingerprint already enrolled to a different BioStar user",
        { matchedUserId: identify.matchedUserId },
      );
    }
    if (identify.duplicate && identify.matchedUserId === ensure.biostarUserId) {
      const confirmed = await client.getUser(ensure.biostarUserId);
      if ((confirmed?.fingerprintTemplateCount ?? 0) > 0) {
        const enrollment = await saveBiometricEnrollment(ctx.organizationId, {
          visitorId: input.visitorId,
          provider: BIOSTAR_FP_PROVIDER,
          enrollmentRef: ensure.biostarUserId,
          status: "enrolled",
          consentAt: new Date().toISOString(),
          enrolledAt: new Date().toISOString(),
          visitId: input.visitId,
          quality: null,
        });
        await writeAuditLog({
          organizationId: ctx.organizationId,
          actorId: ctx.userId,
          action: "BIOSTAR_FINGERPRINT_ENROLLED",
          resourceType: "Visitor",
          resourceId: input.visitorId,
          metadata: {
            visitId: input.visitId,
            biostarUserId: ensure.biostarUserId,
            alreadyEnrolled: true,
            fingerprintTemplateCount: confirmed?.fingerprintTemplateCount ?? null,
          },
        });
        return {
          ok: true,
          code: "already_enrolled",
          message: "Fingerprint already present on BioStar user",
          enrollment,
          biostarUserId: ensure.biostarUserId,
          fingerprintTemplateCount: confirmed?.fingerprintTemplateCount ?? null,
          alreadyEnrolled: true,
        };
      }
    }

    const scan2 = await client.scanFingerprint(device.id);
    await client.verifyFingerprintPair(
      device.id,
      scan1.template0Base64,
      scan2.template0Base64,
    );
    const updated = await client.updateFingerprintTemplates(ensure.biostarUserId, {
      template0Base64: scan1.template0Base64,
      template1Base64: scan2.template0Base64,
    });

    if (updated.fingerprintTemplateCount < 1) {
      return failEnroll(
        ctx,
        input,
        "BIOSTAR_ENROLL_UNCONFIRMED",
        "BioStar accepted the update but fingerprint_template_count is still 0",
        { biostarUserId: ensure.biostarUserId },
      );
    }

    const enrollment = await saveBiometricEnrollment(ctx.organizationId, {
      visitorId: input.visitorId,
      provider: BIOSTAR_FP_PROVIDER,
      enrollmentRef: ensure.biostarUserId,
      status: "enrolled",
      consentAt: new Date().toISOString(),
      enrolledAt: new Date().toISOString(),
      visitId: input.visitId,
      quality: null,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_FINGERPRINT_ENROLLED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: input.visitId,
        biostarUserId: ensure.biostarUserId,
        deviceId: device.id,
        fingerprintTemplateCount: updated.fingerprintTemplateCount,
        // Never log templates
      },
    });

    return {
      ok: true,
      code: "enrolled",
      message: "BioStar confirmed fingerprint enrollment",
      enrollment,
      biostarUserId: ensure.biostarUserId,
      fingerprintTemplateCount: updated.fingerprintTemplateCount,
      alreadyEnrolled: false,
    };
  } catch (error) {
    const message =
      error instanceof BioStarApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "BioStar fingerprint enrollment failed";
    return failEnroll(ctx, input, "BIOSTAR_ENROLL_FAILED", message);
  }
}

export async function reconcileBioStarFingerprintEnrollment(
  ctx: TenantContext,
  visitorId: string,
): Promise<{
  enrolledInBioStar: boolean;
  fingerprintTemplateCount: number;
  entrissEnrollment: BiometricEnrollmentRecord | null;
}> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);

  const link = await getBioStarLink(ctx.organizationId, visitorId);
  const entrissEnrollment = await getBiometricEnrollment(
    ctx.organizationId,
    visitorId,
  );
  if (!link?.biostarUserId || !isBioStarLiveEnabled()) {
    return {
      enrolledInBioStar: false,
      fingerprintTemplateCount: 0,
      entrissEnrollment,
    };
  }
  const client = createBioStarClient();
  const user = await client.getUser(link.biostarUserId);
  const count = user?.fingerprintTemplateCount ?? 0;
  return {
    enrolledInBioStar: count > 0,
    fingerprintTemplateCount: count,
    entrissEnrollment,
  };
}

async function failEnroll(
  ctx: TenantContext,
  input: { visitorId: string; visitId: string },
  code: string,
  message: string,
  extra?: Record<string, unknown>,
): Promise<EnrollBioStarFingerprintResult> {
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "BIOSTAR_FINGERPRINT_ENROLL_FAILED",
    resourceType: "Visitor",
    resourceId: input.visitorId,
    metadata: {
      visitId: input.visitId,
      code,
      message,
      ...extra,
    },
  });
  return {
    ok: false,
    code,
    message,
    enrollment: null,
    biostarUserId: null,
    fingerprintTemplateCount: null,
    alreadyEnrolled: false,
  };
}
