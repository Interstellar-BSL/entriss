export class BioStarApiError extends Error {
  readonly status: number | null;
  readonly retryable: boolean;
  readonly code: string;
  readonly biostarCode: string | null;

  constructor(
    message: string,
    status: number | null,
    retryable: boolean,
    code: string,
    biostarCode: string | null = null,
  ) {
    super(message);
    this.name = "BioStarApiError";
    this.status = status;
    this.retryable = retryable;
    this.code = code;
    this.biostarCode = biostarCode;
  }
}

export function isSessionExpiredError(error: unknown): boolean {
  if (!(error instanceof BioStarApiError)) {
    return false;
  }
  if (error.code === "SESSION_EXPIRED" || error.code === "LOGIN_REQUIRED") {
    return true;
  }
  const message = error.message.toLowerCase();
  return (
    message.includes("login required") ||
    message.includes("session") && message.includes("expir")
  );
}
