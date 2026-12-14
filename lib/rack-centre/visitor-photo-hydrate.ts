import { prisma } from "@/lib/db/client";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";

/**
 * Load displayable visitor photos for a bounded id set only.
 * List screens must not select photoUrl across the full table — Base64 data URLs
 * dominate Neon network transfer.
 */
export async function visitorPhotoUrlsById(
  organizationId: string,
  visitorIds: string[],
): Promise<Map<string, string | null>> {
  const unique = [...new Set(visitorIds.filter(Boolean))];
  if (unique.length === 0) {
    return new Map();
  }

  const rows = await prisma.visitor.findMany({
    where: {
      organizationId,
      id: { in: unique },
      deletedAt: null,
    },
    select: { id: true, photoUrl: true },
  });

  return new Map(rows.map((row) => [row.id, storedImageUrl(row.photoUrl)]));
}
