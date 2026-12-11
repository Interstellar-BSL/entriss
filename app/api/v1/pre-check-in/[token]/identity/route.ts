import { error, success } from "@/lib/api/response";
import { verifyPreCheckInIdentity } from "@/lib/rack-centre/identity.service";

interface RouteContext {
  params: Promise<{ token: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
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
