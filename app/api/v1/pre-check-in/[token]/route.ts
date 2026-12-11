import { error, success } from "@/lib/api/response";
import {
  completePreCheckIn,
  confirmPreCheckInRegistration,
  loadPreCheckIn,
  savePreCheckInDraft,
} from "@/lib/rack-centre/precheckin.service";

interface RouteContext {
  params: Promise<{ token: string }>;
}

function denied(result: { code: string; message: string }) {
  const status = result.code === "PRECHECK_EXPIRED" || result.code === "PRECHECK_REVOKED"
    ? 410
    : result.code === "IDENTITY_REQUIRED"
      ? 422
      : result.code === "VALIDATION_ERROR"
        ? 400
        : 404;
  return error(result.code, result.message, status);
}

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  const loaded = await loadPreCheckIn(token);
  if (!loaded.ok) {
    return denied(loaded.decision);
  }
  return success(loaded.view);
}

export async function PATCH(request: Request, context: RouteContext) {
  const { token } = await context.params;
  const body = (await request.json().catch(() => null)) as { draft?: unknown } | null;
  const saved = await savePreCheckInDraft(token, body?.draft);
  if (!saved.ok) {
    return denied(saved);
  }
  return success(saved.view);
}

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    intent?: string;
    reference?: string;
    email?: string;
    draft?: unknown;
  } | null;

  if (body?.intent === "complete") {
    const completed = await completePreCheckIn(token, body.draft);
    if (!completed.ok) {
      return denied(completed);
    }
    return success(completed.view);
  }

  const reference = body?.reference?.trim() ?? "";
  const email = body?.email?.trim() ?? "";
  if (!reference || !email) {
    return error("VALIDATION_ERROR", "Enter the request reference and email address.", 400);
  }

  const confirmed = await confirmPreCheckInRegistration(token, reference, email);
  if (!confirmed.ok) {
    return denied(confirmed);
  }
  return success(confirmed.view);
}
