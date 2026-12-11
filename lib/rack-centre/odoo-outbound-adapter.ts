import {
  LIVE_OUTBOUND_MESSAGE,
  type OutboundDeliveryResult,
  type OutboundMode,
} from "@/lib/rack-centre/odoo-outbound";

function payloadEcho(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { event: null, reference: null };
  }
  const record = payload as Record<string, unknown>;
  return {
    event: typeof record.event === "string" ? record.event : null,
    reference: typeof record.reference === "string" ? record.reference : null,
  };
}

/**
 * Delivers one outbound payload.
 * SIMULATED accepts it locally. LIVE reports the published contract, which has no write method.
 * Neither mode calls Odoo.
 */
export async function deliverOutbound(
  mode: OutboundMode,
  payload: unknown,
  now: Date,
): Promise<OutboundDeliveryResult> {
  const echo = payloadEcho(payload);

  if (mode === "LIVE") {
    return {
      accepted: false,
      retryable: false,
      statusCode: 405,
      body: {
        sent: false,
        accepted: false,
        error: "method_not_allowed",
        message: LIVE_OUTBOUND_MESSAGE,
        event: echo.event,
        reference: echo.reference,
      },
    };
  }

  return {
    accepted: true,
    retryable: false,
    statusCode: 200,
    body: {
      sent: false,
      simulated: true,
      accepted: true,
      event: echo.event,
      reference: echo.reference,
      receivedAt: now.toISOString(),
    },
  };
}
