import { prisma } from "@/lib/db/client";

export interface VisitorMix {
  newVisitors: number;
  returningVisitors: number;
}

/** Visitors on an access request, split by whether a prior visit record already exists. */
export async function readVisitorMix(organizationId: string, now = new Date()): Promise<VisitorMix> {
  // Id-only selects (no photoUrl / JSON). Distinct visitor ids keep transfer bounded.
  const [linked, completed, checkedIn, verified, inductions] = await Promise.all([
    prisma.visitor.findMany({
      where: { organizationId, deletedAt: null, odooRequestVisitors: { some: {} } },
      select: { id: true },
    }),
    prisma.preCheckIn.findMany({
      where: { organizationId, status: "COMPLETED", revokedAt: null },
      select: { visitorId: true },
      distinct: ["visitorId"],
    }),
    prisma.visit.findMany({
      where: { organizationId, checkedInAt: { not: null } },
      select: { visitorId: true },
      distinct: ["visitorId"],
    }),
    prisma.identityVerification.findMany({
      where: { organizationId, status: "VERIFIED" },
      select: { visitorId: true },
      distinct: ["visitorId"],
    }),
    prisma.hseCompletion.findMany({
      where: {
        organizationId,
        status: "COMPLETED",
        validity: { is: { validUntil: { gt: now } } },
      },
      select: { visitorId: true },
      distinct: ["visitorId"],
    }),
  ]);

  const returning = new Set<string>();
  for (const row of [...completed, ...checkedIn, ...verified, ...inductions]) {
    returning.add(row.visitorId);
  }

  let returningVisitors = 0;
  for (const visitor of linked) {
    if (returning.has(visitor.id)) {
      returningVisitors += 1;
    }
  }

  return {
    newVisitors: linked.length - returningVisitors,
    returningVisitors,
  };
}
