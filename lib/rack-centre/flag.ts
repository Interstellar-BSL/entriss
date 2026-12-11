import { cache } from "react";

import { prisma } from "@/lib/db/client";
import { isRackCentreSlug } from "@/lib/rack-centre/tenant";

/** True only for the Rack Centre organization. A feature-flag row cannot turn this on. */
export const isRackCentrePocEnabled = cache(async (organizationId: string) => {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, isActive: true, deletedAt: null },
    select: { slug: true },
  });
  return isRackCentreSlug(organization?.slug);
});
