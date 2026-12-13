import { prisma } from "@/lib/db/client";

import type { BioStarLinkRecord } from "./biostar-dto";

type OrgSettingsBlob = {
  biostarLinks?: Record<string, BioStarLinkRecord>;
  [key: string]: unknown;
};

function asBlob(settings: unknown): OrgSettingsBlob {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    return {};
  }
  return { ...(settings as OrgSettingsBlob) };
}

export async function getBioStarLink(
  organizationId: string,
  visitorId: string,
): Promise<BioStarLinkRecord | null> {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  if (!org) {
    return null;
  }
  const row = asBlob(org.settings).biostarLinks?.[visitorId];
  if (!row?.biostarUserId || !row.loginId) {
    return null;
  }
  return row;
}

export async function saveBioStarLink(
  organizationId: string,
  record: BioStarLinkRecord,
): Promise<BioStarLinkRecord> {
  // Avoid interactive transactions on high-latency Neon — same read/merge/write
  // pattern as biometric-store, with an extended timeout only when needed.
  await prisma.$transaction(
    async (tx) => {
      const org = await tx.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
        select: { settings: true },
      });
      if (!org) {
        throw new Error("Organization not found");
      }
      const blob = asBlob(org.settings);
      blob.biostarLinks = {
        ...(blob.biostarLinks ?? {}),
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
