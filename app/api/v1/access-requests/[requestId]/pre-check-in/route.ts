import { error, success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import {
  issuePreCheckInInvitation,
  resendPreCheckInInvitation,
  revokePreCheckInInvitation,
  sendNewPreCheckInInvitation,
} from "@/lib/rack-centre/precheckin.service";

export const POST = withTenantParams<{ requestId: string }>(
  async (request, ctx, { requestId }) => {
    const body = (await request.json().catch(() => null)) as {
      requestVisitorId?: string;
      intent?: string;
      acknowledgeReplacement?: boolean;
    } | null;
    const requestVisitorId = body?.requestVisitorId?.trim() ?? "";
    if (!requestVisitorId) {
      return error("VALIDATION_ERROR", "Choose a visitor.", 400);
    }

    if (body?.intent === "revoke") {
      await revokePreCheckInInvitation(ctx, requestId, requestVisitorId);
      return success({ revoked: true });
    }

    if (body?.intent === "resend") {
      const resent = await resendPreCheckInInvitation(ctx, requestId, requestVisitorId, {
        acknowledgeReplacement: body.acknowledgeReplacement === true,
      });
      return success({
        expiresAt: resent.expiresAt.toISOString(),
        email: resent.email,
      });
    }

    if (body?.intent === "send-new") {
      const issued = await sendNewPreCheckInInvitation(ctx, requestId, requestVisitorId);
      return success({
        expiresAt: issued.expiresAt.toISOString(),
        email: issued.email,
      });
    }

    const issued = await issuePreCheckInInvitation(ctx, requestId, requestVisitorId);
    return success({
      expiresAt: issued.expiresAt.toISOString(),
      email: issued.email,
    });
  },
);
