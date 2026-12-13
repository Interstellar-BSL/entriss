import { writeAuditLog } from "@/lib/audit/logger";
import {
  getFingerprintCaptureEvent,
  saveFingerprintCaptureEvent,
  type FingerprintCaptureEventRecord,
} from "@/lib/devices/fingerprint-capture-store";
import { isBioStarLiveEnabled } from "@/lib/integrations/biostar/biostar-config";
import { getBioStarLink } from "@/lib/integrations/biostar/biostar-store";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { ensureBioStarUserCore } from "@/lib/services/biostar-sync.service";
import { ServiceError } from "@/lib/services/errors";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import { prisma } from "@/lib/db/client";

export type FingerprintCaptureUiStatus =
  | "Not started"
  | "Capturing"
  | "Captured"
  | "Failed"
  | "Reader unavailable";

export type BioStarSyncUiStatus =
  | "Not required"
  | "Pending"
  | "Synchronizing"
  | "Synchronized"
  | "Failed"
  | "Not connected";

export type FingerprintEnrollmentUiStatus =
  | "Not enrolled"
  | "Enrollment unavailable";

/**
 * After browser HID capture (sample already discarded), record the event and
 * sync the visitor user into BioStar. Never accepts biometric payloads.
 */
export async function completeHidCaptureBioStarSync(
  ctx: TenantContext,
  input: {
    visitorId: string;
    visitId: string;
    consentConfirmed: boolean;
    captureSucceeded: boolean;
    captureCode?: string | null;
    captureMessage?: string | null;
    discardedPayloadLength?: number | null;
    sampleRef?: string | null;
    provider?: string;
  },
): Promise<{
  ok: boolean;
  captureStatus: FingerprintCaptureUiStatus;
  biostarSyncStatus: BioStarSyncUiStatus;
  enrollmentStatus: FingerprintEnrollmentUiStatus;
  biostarUserId: string | null;
  loginId: string | null;
  created: boolean;
  updated: boolean;
  message: string;
  bothSucceeded: boolean;
  captureEvent: FingerprintCaptureEventRecord | null;
}> {
  requirePermission(ctx, PERMISSIONS.VISIT_CHECK_IN);
  await assertRackCentreEnabled(ctx);

  const provider = input.provider?.trim() || "hid-digitalpersona";
  const enrollmentStatus: FingerprintEnrollmentUiStatus = "Enrollment unavailable";

  if (!input.consentConfirmed) {
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "FINGERPRINT_CAPTURE_FAILED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: input.visitId,
        provider,
        outcome: "consent_required",
      },
    });
    return {
      ok: false,
      captureStatus: "Failed",
      biostarSyncStatus: isBioStarLiveEnabled() ? "Pending" : "Not connected",
      enrollmentStatus,
      biostarUserId: null,
      loginId: null,
      created: false,
      updated: false,
      message: "Explicit fingerprint capture consent is required.",
      bothSucceeded: false,
      captureEvent: null,
    };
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

  const visit = await prisma.visit.findFirst({
    where: {
      id: input.visitId,
      organizationId: ctx.organizationId,
      visitorId: visitor.id,
    },
    select: { id: true },
  });
  if (!visit) {
    throw new ServiceError("VISIT_NOT_FOUND", "Visit not found for visitor");
  }

  const nowIso = new Date().toISOString();

  if (!input.captureSucceeded) {
    const failureCode = input.captureCode ?? "error";
    const captureStatus: FingerprintCaptureUiStatus =
      failureCode === "reader_disconnected" ||
      failureCode === "agent_unavailable" ||
      failureCode === "sdk_unavailable" ||
      failureCode === "driver_missing"
        ? "Reader unavailable"
        : "Failed";

    const event = await saveFingerprintCaptureEvent(ctx.organizationId, {
      visitorId: visitor.id,
      visitId: visit.id,
      provider,
      outcome: "failed",
      consentAt: nowIso,
      capturedAt: nowIso,
      discardedPayloadLength: null,
      sampleRef: null,
      failureCode,
      biostarUserId: null,
      biostarSyncStatus: "pending",
      biostarSyncedAt: null,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "FINGERPRINT_CAPTURE_FAILED",
      resourceType: "Visitor",
      resourceId: visitor.id,
      metadata: {
        visitId: visit.id,
        provider,
        outcome: failureCode,
        message: input.captureMessage ?? null,
      },
    });

    return {
      ok: false,
      captureStatus,
      biostarSyncStatus: "Pending",
      enrollmentStatus,
      biostarUserId: null,
      loginId: null,
      created: false,
      updated: false,
      message: input.captureMessage ?? "Fingerprint capture failed.",
      bothSucceeded: false,
      captureEvent: event,
    };
  }

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "FINGERPRINT_CAPTURE_COMPLETED",
    resourceType: "Visitor",
    resourceId: visitor.id,
    metadata: {
      visitId: visit.id,
      provider,
      outcome: "captured",
      discardedPayloadLength: input.discardedPayloadLength ?? null,
      sampleRef: input.sampleRef ?? null,
      enrollment: false,
    },
  });

  if (!isBioStarLiveEnabled()) {
    const event = await saveFingerprintCaptureEvent(ctx.organizationId, {
      visitorId: visitor.id,
      visitId: visit.id,
      provider,
      outcome: "captured",
      consentAt: nowIso,
      capturedAt: nowIso,
      discardedPayloadLength: input.discardedPayloadLength ?? null,
      sampleRef: input.sampleRef ?? null,
      failureCode: null,
      biostarUserId: null,
      biostarSyncStatus: "not_connected",
      biostarSyncedAt: null,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_USER_SYNC_FAILED",
      resourceType: "Visitor",
      resourceId: visitor.id,
      metadata: {
        visitId: visit.id,
        outcome: "not_connected",
        message: "BioStar live mode is not enabled on this host",
      },
    });

    return {
      ok: false,
      captureStatus: "Captured",
      biostarSyncStatus: "Not connected",
      enrollmentStatus,
      biostarUserId: null,
      loginId: null,
      created: false,
      updated: false,
      message:
        "Fingerprint captured successfully. BioStar is not connected from this environment (local lab required; deployed hosts cannot call laptop localhost).",
      bothSucceeded: false,
      captureEvent: event,
    };
  }

  try {
    const sync = await ensureBioStarUserCore(ctx, {
      visitorId: visitor.id,
      visitId: visit.id,
    });

    const biostarSyncStatus: BioStarSyncUiStatus = sync.skipped
      ? "Not required"
      : "Synchronized";
    const message = sync.skipped
      ? "Fingerprint captured successfully. BioStar visitor record already confirmed — no update required."
      : "Fingerprint captured successfully. Visitor record synchronized with BioStar 2.";

    // Confirm read-back already happens inside ensure; refresh link for response.
    const event = await saveFingerprintCaptureEvent(ctx.organizationId, {
      visitorId: visitor.id,
      visitId: visit.id,
      provider,
      outcome: "captured",
      consentAt: nowIso,
      capturedAt: nowIso,
      discardedPayloadLength: input.discardedPayloadLength ?? null,
      sampleRef: input.sampleRef ?? null,
      failureCode: null,
      biostarUserId: sync.biostarUserId,
      biostarSyncStatus: sync.skipped ? "not_required" : "synchronized",
      biostarSyncedAt: nowIso,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_VISITOR_SYNCHRONIZED",
      resourceType: "Visitor",
      resourceId: visitor.id,
      metadata: {
        visitId: visit.id,
        biostarUserId: sync.biostarUserId,
        loginId: sync.loginId,
        created: sync.created,
        updated: sync.updated,
        skipped: sync.skipped,
        skipReason: sync.skipReason ?? null,
        enrollment: false,
      },
    });

    return {
      ok: true,
      captureStatus: "Captured",
      biostarSyncStatus,
      enrollmentStatus,
      biostarUserId: sync.biostarUserId,
      loginId: sync.loginId,
      created: sync.created,
      updated: sync.updated,
      message,
      bothSucceeded: true,
      captureEvent: event,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "BioStar visitor synchronization failed";

    const event = await saveFingerprintCaptureEvent(ctx.organizationId, {
      visitorId: visitor.id,
      visitId: visit.id,
      provider,
      outcome: "captured",
      consentAt: nowIso,
      capturedAt: nowIso,
      discardedPayloadLength: input.discardedPayloadLength ?? null,
      sampleRef: input.sampleRef ?? null,
      failureCode: null,
      biostarUserId: null,
      biostarSyncStatus: "failed",
      biostarSyncedAt: null,
    });

    // ensureBioStarUserCore already writes BIOSTAR_USER_SYNC_FAILED on its path;
    // add a capture-sync scoped note only when core did not (e.g. unexpected).
    if (!(error instanceof ServiceError && error.code === "BIOSTAR_SYNC_FAILED")) {
      await writeAuditLog({
        organizationId: ctx.organizationId,
        actorId: ctx.userId,
        action: "BIOSTAR_USER_SYNC_FAILED",
        resourceType: "Visitor",
        resourceId: visitor.id,
        metadata: {
          visitId: visit.id,
          outcome: "failed",
          message,
        },
      });
    }

    return {
      ok: false,
      captureStatus: "Captured",
      biostarSyncStatus: "Failed",
      enrollmentStatus,
      biostarUserId: null,
      loginId: null,
      created: false,
      updated: false,
      message: `Fingerprint captured successfully. BioStar synchronization failed: ${message}`,
      bothSucceeded: false,
      captureEvent: event,
    };
  }
}

export async function getVisitorCaptureSyncStatus(
  ctx: TenantContext,
  visitorId: string,
) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);

  const event = await getFingerprintCaptureEvent(ctx.organizationId, visitorId);
  const link = await getBioStarLink(ctx.organizationId, visitorId);

  const captureStatus: FingerprintCaptureUiStatus = !event
    ? "Not started"
    : event.outcome === "captured"
      ? "Captured"
      : event.failureCode === "reader_disconnected" ||
          event.failureCode === "agent_unavailable" ||
          event.failureCode === "sdk_unavailable"
        ? "Reader unavailable"
        : "Failed";

  const biostarSyncStatus: BioStarSyncUiStatus = !isBioStarLiveEnabled()
    ? "Not connected"
    : event?.biostarSyncStatus === "synchronized" || link?.biostarUserId
      ? "Synchronized"
      : event?.biostarSyncStatus === "failed"
        ? "Failed"
        : "Pending";

  return {
    captureStatus,
    biostarSyncStatus,
    enrollmentStatus: "Enrollment unavailable" as const,
    biostarUserId: link?.biostarUserId ?? event?.biostarUserId ?? null,
    lastCaptureAt: event?.capturedAt ?? null,
    lastSyncedAt: link?.lastSyncedAt ?? event?.biostarSyncedAt ?? null,
  };
}
