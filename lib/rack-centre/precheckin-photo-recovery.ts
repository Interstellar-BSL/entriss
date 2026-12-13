import { prisma } from "@/lib/db/client";
import {
  resolveVisitorPhotoUrl,
  storedImageUrl,
} from "@/lib/rack-centre/stored-image";
import { recordVisitEvent } from "@/lib/services/internal/visit-events";
import { extractCheckInMediaFromVisit } from "@/lib/visits/check-in-media";

export { resolveVisitorPhotoUrl };

/**
 * Rehydrate a visitor photo from a completed pre-check-in draft when the
 * profile photo is missing but a valid stored image still exists in draftData.
 * Also records a check_in.capture event on the visit when one is absent.
 */
export async function recoverPreCheckInPhotoForVisit(input: {
  organizationId: string;
  visitorId: string;
  visitId: string;
}): Promise<{
  photoUrl: string | null;
  recovered: boolean;
  source: "visitor" | "pre_check_in_draft" | "visit_event" | "none";
}> {
  const visitor = await prisma.visitor.findFirst({
    where: {
      id: input.visitorId,
      organizationId: input.organizationId,
      deletedAt: null,
    },
    select: { id: true, photoUrl: true },
  });
  if (!visitor) {
    return { photoUrl: null, recovered: false, source: "none" };
  }

  const events = await prisma.visitEvent.findMany({
    where: {
      organizationId: input.organizationId,
      visitId: input.visitId,
      type: "check_in.capture",
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { type: true, payload: true, createdAt: true, id: true },
  });

  const existing = extractCheckInMediaFromVisit({
    visitor: { photoUrl: visitor.photoUrl },
    events: events.map((event) => ({
      id: event.id,
      type: event.type,
      payload: event.payload,
      createdAt: event.createdAt,
      actor: null,
    })) as Parameters<typeof extractCheckInMediaFromVisit>[0]["events"],
  });
  if (existing.photoUrl) {
    if (!storedImageUrl(visitor.photoUrl) && existing.photoUrl) {
      await prisma.visitor.update({
        where: { id: visitor.id },
        data: { photoUrl: existing.photoUrl },
      });
      return {
        photoUrl: existing.photoUrl,
        recovered: true,
        source: "visit_event",
      };
    }
    return {
      photoUrl: existing.photoUrl,
      recovered: false,
      source: storedImageUrl(visitor.photoUrl) ? "visitor" : "visit_event",
    };
  }

  const completed = await prisma.preCheckIn.findFirst({
    where: {
      organizationId: input.organizationId,
      visitorId: input.visitorId,
      status: "COMPLETED",
      requestVisitor: { visitId: input.visitId },
    },
    orderBy: { completedAt: "desc" },
    select: { id: true, draftData: true },
  });

  const draft =
    completed?.draftData && typeof completed.draftData === "object"
      ? (completed.draftData as Record<string, unknown>)
      : null;
  const draftPhoto = storedImageUrl(draft?.photoDataUrl ?? draft?.photoUrl);
  if (!draftPhoto) {
    // Fall back to any completed pre-check-in for this visitor with a photo.
    const anyCompleted = await prisma.preCheckIn.findFirst({
      where: {
        organizationId: input.organizationId,
        visitorId: input.visitorId,
        status: "COMPLETED",
      },
      orderBy: { completedAt: "desc" },
      select: { id: true, draftData: true },
    });
    const anyDraft =
      anyCompleted?.draftData && typeof anyCompleted.draftData === "object"
        ? (anyCompleted.draftData as Record<string, unknown>)
        : null;
    const anyPhoto = storedImageUrl(anyDraft?.photoDataUrl ?? anyDraft?.photoUrl);
    if (!anyPhoto) {
      return { photoUrl: null, recovered: false, source: "none" };
    }
    await prisma.visitor.update({
      where: { id: visitor.id },
      data: { photoUrl: anyPhoto },
    });
    await recordVisitEvent(input.organizationId, input.visitId, "check_in.capture", {
      source: "pre_check_in_recovery",
      photoUrl: anyPhoto,
      preCheckInId: anyCompleted?.id ?? null,
    });
    return {
      photoUrl: anyPhoto,
      recovered: true,
      source: "pre_check_in_draft",
    };
  }

  await prisma.visitor.update({
    where: { id: visitor.id },
    data: { photoUrl: draftPhoto },
  });
  await recordVisitEvent(input.organizationId, input.visitId, "check_in.capture", {
    source: "pre_check_in_recovery",
    photoUrl: draftPhoto,
    preCheckInId: completed?.id ?? null,
  });

  return {
    photoUrl: draftPhoto,
    recovered: true,
    source: "pre_check_in_draft",
  };
}

