import { prisma } from "@/lib/db/client";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { shouldBlockVisitQr } from "@/lib/rack-centre/precheckin-token";
import { base64UrlEncode, getQrSigningSecret, signHmacSha256 } from "@/lib/utils/crypto";

const PASS_PREFIX = "entriss.precheck.v1";

export function encodePreCheckInPass(input: {
  preCheckInId: string;
  organizationId: string;
  expiresAt: Date;
}): string {
  const body = base64UrlEncode(JSON.stringify({
    v: 1,
    preCheckInId: input.preCheckInId,
    organizationId: input.organizationId,
    exp: Math.floor(input.expiresAt.getTime() / 1000),
  }));
  const signature = signHmacSha256(body, getQrSigningSecret());
  return `${PASS_PREFIX}.${body}.${signature}`;
}

/**
 * Rack Centre visits stay without a usable QR until that visitor's pre-check-in is complete.
 * Entriss visits, and Rack Centre mode when the flag is off, are unchanged.
 */
export async function rackCentreVisitQrBlocked(
  organizationId: string,
  visitId: string,
): Promise<boolean> {
  const flagEnabled = await isRackCentrePocEnabled(organizationId);
  if (!flagEnabled) {
    return false;
  }

  const visit = await prisma.visit.findFirst({
    where: { id: visitId, organizationId },
    select: { id: true, visitorId: true, odooAccessRequestId: true },
  });
  if (!visit) {
    return false;
  }

  const requestVisitor = await prisma.odooRequestVisitor.findFirst({
    where: {
      organizationId,
      OR: [
        { visitId: visit.id },
        ...(visit.odooAccessRequestId
          ? [{ accessRequestId: visit.odooAccessRequestId, visitorId: visit.visitorId }]
          : []),
      ],
    },
    select: { id: true },
  });

  const rackLinked = Boolean(requestVisitor || visit.odooAccessRequestId);
  if (!rackLinked) {
    return false;
  }

  const completed = requestVisitor
    ? await prisma.preCheckIn.findFirst({
        where: {
          organizationId,
          requestVisitorId: requestVisitor.id,
          status: "COMPLETED",
          activeKey: { not: null },
        },
        select: { id: true },
      })
    : null;

  return shouldBlockVisitQr({
    flagEnabled,
    rackLinked,
    completed: Boolean(completed),
  });
}
