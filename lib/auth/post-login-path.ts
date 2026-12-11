/**
 * Same-origin path to open after credentials sign-in.
 * Rejects absolute and protocol-relative values so a crafted callbackUrl
 * cannot leave the application.
 */
export function resolvePostLoginPath(callbackUrl: string | null | undefined): string {
  if (!callbackUrl) {
    return "/";
  }

  const value = callbackUrl.trim();
  if (!value.startsWith("/")) {
    return "/";
  }

  if (value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }

  if (value.includes("\\") || value.includes("://") || /[\u0000-\u001F\u007F]/.test(value)) {
    return "/";
  }

  return value;
}
