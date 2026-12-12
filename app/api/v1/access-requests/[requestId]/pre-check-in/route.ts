import { error, success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import { sendArrivalQrEmail } from "@/lib/rack-centre/arrival-qr-email";
import { prisma } from "@/lib/db/client";
import {
  issuePreCheckInInvitation,
  resendPreCheckInInvitation,
  revokePreCheckInInvitation,
  sendNewPreCheckInInvitation,
} from "@/lib/rack-centre/precheckin.service";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { AccessRequestNotFoundError, ServiceError } from "@/lib/services/errors";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";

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

    if (body?.intent === "resend-arrival-qr") {
      requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
      await assertRackCentreEnabled(ctx);
      const request = await prisma.odooAccessRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: { id: true },
      });
      if (!request) {
        throw new AccessRequestNotFoundError(requestId);
      }
      const preCheck = await prisma.preCheckIn.findFirst({
        where: {
          organizationId: ctx.organizationId,
          accessRequestId: requestId,
          requestVisitorId,
          status: "COMPLETED",
          activeKey: { not: null },
        },
        select: { id: true, qrToken: true },
        orderBy: { updatedAt: "desc" },
      });
      if (!preCheck?.qrToken) {
        throw new ServiceError(
          "PRECHECK_INCOMPLETE",
          "A confirmation email is sent only after pre-check-in completes and a visit QR is issued.",
        );
      }
      const email = await sendArrivalQrEmail({
        organizationId: ctx.organizationId,
        preCheckInId: preCheck.id,
        kind: "resend",
        actorId: ctx.userId,
      });
      return success({ email });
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
