import { normalizeCapturedDocuments } from "@/lib/visits/check-in-media";

export type VisitQrState = "not_issued" | "active" | "expired" | "revoked";

/** A stored image URL or data URL. A filename is not a captured photo. */
export function storedImageUrl(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const text = value.trim();
  if (!text || text.length > 2_000_000) {
    return null;
  }
  if (
    text.startsWith("data:image/") ||
    text.startsWith("https://") ||
    text.startsWith("http://") ||
    text.startsWith("/")
  ) {
    return text;
  }
  return null;
}

export function capturedVisitPhoto(
  events: ReadonlyArray<{ payload: unknown }>,
): string | null {
  for (const event of events) {
    const payload = event.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      continue;
    }
    const record = payload as Record<string, unknown>;
    const photo = storedImageUrl(record.photoUrl) ?? storedImageUrl(record.photo);
    if (photo) {
      return photo;
    }
  }
  return null;
}

/** Status only. Image URLs and document bytes are not returned. */
export function identificationDocumentStatus(
  events: ReadonlyArray<{ payload: unknown }>,
): string {
  for (const event of events) {
    const payload = event.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      continue;
    }
    const documents = normalizeCapturedDocuments(
      (payload as Record<string, unknown>).documents,
    );
    if (documents.length === 0) {
      continue;
    }
    if (documents.length === 1) {
      const label = documents[0]?.label?.trim() || documents[0]?.type || "Document";
      return `Recorded · ${label}`;
    }
    return `Recorded · ${documents.length} documents`;
  }
  return "No identification document recorded";
}

export function visitQrState(input: {
  payload: string | null;
  expiresAt: Date | null;
  revoked: boolean;
  now: Date;
}): VisitQrState {
  if (input.revoked && !input.payload) {
    return "revoked";
  }
  if (!input.payload) {
    return "not_issued";
  }
  if (input.expiresAt && input.expiresAt.getTime() <= input.now.getTime()) {
    return "expired";
  }
  if (input.revoked) {
    return "revoked";
  }
  return "active";
}
