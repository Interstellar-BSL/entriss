export class OdooApiError extends Error {
  readonly status: number | null;
  readonly retryable: boolean;
  readonly code: string;

  constructor(
    message: string,
    status: number | null,
    retryable: boolean,
    code: string,
  ) {
    super(message);
    this.name = "OdooApiError";
    this.status = status;
    this.retryable = retryable;
    this.code = code;
  }
}
