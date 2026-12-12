import { prisma } from "@/lib/db/client";
import { asBlob, type OrgDeviceSettingsBlob } from "@/lib/devices/config";
import type { BiometricEnrollmentRecord } from "@/lib/devices/types";

/**
 * Stores opaque enrollment references in Organization.settings JSON.
 * Never stores raw biometric samples. Avoids a dedicated table for POC.
 */
export async function getBiometricEnrollment(
  organizationId: string,
  visitorId: string,
): Promise<BiometricEnrollmentRecord | null> {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  if (!org) {
    return null;
  }
  const blob = asBlob(org.settings);
  const row = blob.biometricEnrollments?.[visitorId];
  if (!row || row.status !== "enrolled") {
    return null;
  }
  return row;
}

export async function listBiometricEnrollmentStatuses(
  organizationId: string,
  visitorIds: string[],
): Promise<Map<string, BiometricEnrollmentRecord>> {
  const map = new Map<string, BiometricEnrollmentRecord>();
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
  const enrollments = asBlob(org.settings).biometricEnrollments ?? {};
  for (const visitorId of visitorIds) {
    const row = enrollments[visitorId];
    if (row?.status === "enrolled") {
      map.set(visitorId, row);
    }
  }
  return map;
}

export async function saveBiometricEnrollment(
  organizationId: string,
  record: BiometricEnrollmentRecord,
): Promise<BiometricEnrollmentRecord> {
  if (!record.enrollmentRef || record.status !== "enrolled") {
    throw new Error("Refusing to persist an unconfirmed biometric enrollment");
  }

  await prisma.$transaction(async (tx) => {
    const org = await tx.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { settings: true },
    });
    if (!org) {
      throw new Error("Organization not found");
    }
    const blob: OrgDeviceSettingsBlob = { ...asBlob(org.settings) };
    blob.biometricEnrollments = {
      ...(blob.biometricEnrollments ?? {}),
      [record.visitorId]: record,
    };
    await tx.organization.update({
      where: { id: organizationId },
      data: { settings: blob as object },
    });
  });

  return record;
}

export { enrollmentLabel } from "@/lib/devices/enrollment-label";
