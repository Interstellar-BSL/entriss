import { ApiError } from "@/lib/api/client";
import { resolveVisitFromQr } from "@/lib/api/visits";
import {
  bufferLooksComplete,
  extractQrTokenFromPayload,
} from "@/lib/kiosk/qr-wedge";
import {
  formatQrVisitorError,
  mapQrResolveError,
  NON_RETRYABLE_QR_CODES,
} from "@/lib/kiosk/qr-resolve-errors";
import {
  incrementRetryState,
  resetRetryState,
  type RetryState,
} from "@/lib/shared/retry/retry-state";
import type { VisitWithRelations } from "@/lib/services/internal/visit-include";

export const RESOLVE_RETRY_MS = 750;
export const MAX_RESOLVE_RETRIES = 3;
export const RESOLVE_TIMEOUT_MS = 12_000;

export type ResolveQrSuccess = {
  kind: "success";
  visit: VisitWithRelations;
  qr: Awaited<ReturnType<typeof resolveVisitFromQr>>["qr"];
  retryState: RetryState;
};

export type ResolveQrFailure = {
  kind: "failed";
  title: string;
  message: string;
  code?: string;
  timedOut: boolean;
  retryState: RetryState;
};

export type ResolveQrAborted = {
  kind: "aborted";
};

export type ResolveQrOutcome = ResolveQrSuccess | ResolveQrFailure | ResolveQrAborted;

function isNonRetryable(error: unknown): boolean {
  return error instanceof ApiError && NON_RETRYABLE_QR_CODES.has(error.code);
}

export async function resolveQrWithRetry(
  qrToken: string,
  options: {
    shouldAbort?: () => boolean;
    onAttemptStart?: (attempt: number, retryState: RetryState) => void;
  } = {},
): Promise<ResolveQrOutcome> {
  let retryState = resetRetryState();
  let lastError: unknown = null;
  let timedOut = false;

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
  }, RESOLVE_TIMEOUT_MS);

  try {
    const token = extractQrTokenFromPayload(qrToken);
    if (!token || !bufferLooksComplete(token)) {
      const mapped = mapQrResolveError(
        new ApiError(
          "QR_MALFORMED",
          "QR code is incomplete or unreadable. Keep the code steady and rescan.",
          400,
        ),
      );
      const formatted = formatQrVisitorError(mapped);
      return {
        kind: "failed",
        title: formatted.title,
        message: formatted.message,
        code: mapped.code,
        timedOut: false,
        retryState,
      };
    }

    for (let attempt = 0; attempt < MAX_RESOLVE_RETRIES; attempt += 1) {
      if (options.shouldAbort?.()) {
        return { kind: "aborted" };
      }

      if (timedOut) {
        break;
      }

      options.onAttemptStart?.(attempt, retryState);

      try {
        const resolved = await resolveVisitFromQr(token);
        return {
          kind: "success",
          visit: resolved.visit,
          qr: resolved.qr,
          retryState,
        };
      } catch (error) {
        lastError = error;
        if (isNonRetryable(error)) {
          break;
        }
        retryState = incrementRetryState(retryState, MAX_RESOLVE_RETRIES);

        if (attempt < MAX_RESOLVE_RETRIES - 1 && !timedOut) {
          await new Promise((resolve) => window.setTimeout(resolve, RESOLVE_RETRY_MS));
        }
      }
    }

    if (timedOut) {
      const mapped = mapQrResolveError(
        new ApiError("TIMEOUT", "Request timed out. Please try again.", 408),
      );
      const formatted = formatQrVisitorError({ ...mapped, code: "TIMEOUT" });
      return {
        kind: "failed",
        title: "Request timed out",
        message: formatted.message,
        code: "TIMEOUT",
        timedOut: true,
        retryState,
      };
    }

    const mapped = mapQrResolveError(lastError);
    const formatted = formatQrVisitorError(mapped);
    return {
      kind: "failed",
      title: formatted.title,
      message: formatted.message,
      code: mapped.code,
      timedOut: false,
      retryState,
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
