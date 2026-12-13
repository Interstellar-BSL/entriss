import { prisma } from "@/lib/db/client";
import { asBlob, type OrgDeviceSettingsBlob } from "@/lib/devices/config";

/**
 * Opaque HID capture event — never stores samples/templates.
 * Distinct from biometric enrollment records.
 */
export type FingerprintCaptureEventRecord = {
  visitorId: string;
  visitId: string;
  provider: string;
  outcome: "captured" | "failed";
  consentAt: string;
  capturedAt: string;
  /** Discarded Intermediate payload length only — never the sample. */
  discardedPayloadLength: number | null;
  sampleRef: string | null;
  failureCode: string | null;
  biostarUserId: string | null;
  biostarSyncStatus:
    | "pending"
    | "synchronized"
    | "failed"
    | "not_connected"
    | "not_required";
  biostarSyncedAt: string | null;
};

function asCaptureBlob(settings: unknown): OrgDeviceSettingsBlob {
  return asBlob(settings);
}

export async function getFingerprintCaptureEvent(
  organizationId: string,
  visitorId: string,
): Promise<FingerprintCaptureEventRecord | null> {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  if (!org) {
    return null;
  }
  const row = asCaptureBlob(org.settings).fingerprintCaptureEvents?.[visitorId];
  return (row as FingerprintCaptureEventRecord | undefined) ?? null;
}

export async function listFingerprintCaptureEvents(
  organizationId: string,
  visitorIds: string[],
): Promise<Map<string, FingerprintCaptureEventRecord>> {
  const map = new Map<string, FingerprintCaptureEventRecord>();
  if (visitorIds.length === 0) {
    return map;
  }
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  if (!org) {
    return map;
  }
  const rows = asCaptureBlob(org.settings).fingerprintCaptureEvents ?? {};
  for (const visitorId of visitorIds) {
    const row = rows[visitorId];
    if (row) {
      map.set(visitorId, row);
    }
  }
  return map;
}

export async function saveFingerprintCaptureEvent(
  organizationId: string,
  record: FingerprintCaptureEventRecord,
): Promise<FingerprintCaptureEventRecord> {
  await prisma.$transaction(
    async (tx) => {
      const org = await tx.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
        select: { settings: true },
      });
      if (!org) {
        throw new Error("Organization not found");
      }
      const blob = asCaptureBlob(org.settings);
      blob.fingerprintCaptureEvents = {
        ...(blob.fingerprintCaptureEvents ?? {}),
        [record.visitorId]: record,
      };
      await tx.organization.update({
        where: { id: organizationId },
        data: { settings: blob as object },
      });
    },
    { maxWait: 20_000, timeout: 30_000 },
  );
  return record;
}
