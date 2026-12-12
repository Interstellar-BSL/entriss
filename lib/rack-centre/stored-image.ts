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
