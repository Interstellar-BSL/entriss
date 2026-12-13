import type { IntegrationConnectionStatus } from "@prisma/client";

import { prisma } from "@/lib/db/client";

export const BIOSTAR_CONNECTION_KEY = "biostar";

export async function upsertBioStarConnection(
  organizationId: string,
  input: {
    status: IntegrationConnectionStatus;
    lastSuccessAt?: Date | null;
    lastError?: string | null;
  },
) {
  return prisma.integrationConnection.upsert({
    where: {
      organizationId_key: {
        organizationId,
        key: BIOSTAR_CONNECTION_KEY,
      },
    },
    create: {
      organizationId,
      key: BIOSTAR_CONNECTION_KEY,
      status: input.status,
      lastSuccessAt: input.lastSuccessAt ?? null,
      lastError: input.lastError ?? null,
    },
    update: {
      status: input.status,
      lastSuccessAt:
        input.lastSuccessAt === undefined ? undefined : input.lastSuccessAt,
      lastError: input.lastError === undefined ? undefined : input.lastError,
    },
  });
}

export async function getBioStarConnection(organizationId: string) {
  return prisma.integrationConnection.findUnique({
    where: {
      organizationId_key: {
        organizationId,
        key: BIOSTAR_CONNECTION_KEY,
      },
    },
  });
}
