import type { Prisma } from "@prisma/client";

import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";

/** True when this organization should see only Rack Centre visitors and visits. */
export async function isRackCentreDataIsolated(organizationId: string) {
  return isRackCentrePocEnabled(organizationId);
}

export function rackCentreVisitWhere(isolated: boolean): Prisma.VisitWhereInput {
  if (!isolated) {
    return {};
  }
  return { odooAccessRequestId: { not: null } };
}

export function rackCentreVisitorWhere(isolated: boolean): Prisma.VisitorWhereInput {
  if (!isolated) {
    return {};
  }
  return { odooPartnerId: { not: null } };
}
