import { enforceApiRateLimit, RateLimitError } from "@/lib/api/rate-limit";
import { error, getRequestMeta, success } from "@/lib/api/response";
import { verifyPreCheckInIdentity } from "@/lib/rack-centre/identity.service";

interface RouteContext {
  params: Promise<{ token: string }>;
}

/** Prembly calls are billed. Cap attempts per invitation token and client IP. */
const IDENTITY_RATE_LIMIT = { max: 5, windowMs: 15 * 60_000 };

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  const meta = getRequestMeta(request);
  try {
    enforceApiRateLimit(
      "precheck-identity",
      `${token}:${meta.ipAddress ?? "unknown"}`,
      IDENTITY_RATE_LIMIT.max,
      IDENTITY_RATE_LIMIT.windowMs,
    );
  } catch (err) {
    if (err instanceof RateLimitError) {
      const response = error(err.code, err.message, 429);
      response.headers.set("Retry-After", String(err.retryAfterSeconds));
      return response;
    }
    throw err;
  }

  const body = (await request.json().catch(() => null)) as { number?: unknown } | null;
  const number = typeof body?.number === "string" ? body.number.trim() : "";
  const result = await verifyPreCheckInIdentity(token, number);
  if (!result.ok) {
    const status = result.code === "PRECHECK_EXPIRED" || result.code === "PRECHECK_REVOKED"
      ? 410
      : result.code === "VALIDATION_ERROR"
        ? 400
        : 404;
    return error(result.code, result.message, status);
  }
  return success({ identity: result.identity, message: result.message });
}
