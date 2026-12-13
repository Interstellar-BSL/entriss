import {
  getOdooAccessRequestBasePath,
  getOdooBaseUrl,
  getOdooWriteToken,
  isOdooWriteConfigured,
} from "@/lib/integrations/odoo/odoo-config";
import { OdooApiError } from "@/lib/integrations/odoo/odoo-errors";
import {
  createOdooWriteClient,
  readReturnedExternalRef,
  readReturnedOdooVisitorId,
  type OdooWriteClient,
} from "@/lib/integrations/odoo/odoo-write-client";
import { classifyOdooWriteError } from "@/lib/integrations/odoo/odoo-write-errors";

import {
  WRITE_TOKEN_MISSING_MESSAGE,
  type OutboundDeliveryResult,
  type OutboundEventType,
  type OutboundMode,
} from "@/lib/rack-centre/odoo-outbound";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function readString(record: Record<string, unknown> | null, key: string): string | null {
  if (!record) {
    return null;
  }
  const value = record[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function payloadEcho(payload: unknown) {
  const record = asRecord(payload);
  return {
    event: readString(record, "event"),
    reference: readString(record, "reference"),
    eventType: readString(record, "eventType") as OutboundEventType | null,
  };
}

function readNestedString(
  record: Record<string, unknown> | null,
  parent: string,
  key: string,
): string | null {
  if (!record) {
    return null;
  }
  const nested = asRecord(record[parent]);
  return readString(nested, key);
}

export type OutboundAdapterDeps = {
  writeClient?: OdooWriteClient;
  isWriteConfigured?: () => boolean;
};

/**
 * Delivers one outbound payload.
 * SIMULATED accepts locally and never calls Odoo.
 * LIVE performs documented v2.0 write operations with the write token.
 */
export async function deliverOutbound(
  mode: OutboundMode,
  payload: unknown,
  now: Date,
  deps: OutboundAdapterDeps = {},
): Promise<OutboundDeliveryResult> {
  const echo = payloadEcho(payload);
  const record = asRecord(payload);

  if (mode === "SIMULATED") {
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
      acknowledgment: null,
    };
  }

  const writeConfigured = deps.isWriteConfigured ?? isOdooWriteConfigured;
  if (!writeConfigured()) {
    return {
      accepted: false,
      retryable: false,
      statusCode: 503,
      body: {
        sent: false,
        accepted: false,
        error: "token_not_configured",
        message: WRITE_TOKEN_MISSING_MESSAGE,
        event: echo.event,
        reference: echo.reference,
      },
      acknowledgment: null,
    };
  }

  const client =
    deps.writeClient ??
    createOdooWriteClient({
      baseUrl: getOdooBaseUrl() as string,
      writeToken: getOdooWriteToken() as string,
      accessRequestBasePath: getOdooAccessRequestBasePath(),
    });

  const eventType =
    (readString(record, "eventType") as OutboundEventType | null) ??
    mapLegacyEventName(readString(record, "event"));

  try {
    const result = await executeLiveWrite(client, eventType, record);
    return {
      accepted: true,
      retryable: false,
      statusCode: result.statusCode,
      body: {
        sent: true,
        simulated: false,
        accepted: true,
        changed: result.changed,
        event: echo.event,
        reference: echo.reference,
        odooVisitorId: readReturnedOdooVisitorId(result.visitor),
        externalRef: readReturnedExternalRef(result.visitor),
      },
      acknowledgment: result.body,
    };
  } catch (error) {
    if (error instanceof OdooApiError) {
      const classification = classifyOdooWriteError({
        status: error.status,
        code: error.code,
      });
      return {
        accepted: false,
        retryable: classification === "retryable",
        statusCode: error.status ?? 500,
        body: {
          sent: true,
          simulated: false,
          accepted: false,
          error: error.code,
          message: error.message,
          classification,
          event: echo.event,
          reference: echo.reference,
        },
        acknowledgment: null,
      };
    }
    const message = error instanceof Error ? error.message : "Outbound delivery failed.";
    return {
      accepted: false,
      retryable: true,
      statusCode: 500,
      body: {
        sent: false,
        accepted: false,
        error: "delivery_error",
        message,
        event: echo.event,
        reference: echo.reference,
      },
      acknowledgment: null,
    };
  }
}

function mapLegacyEventName(event: string | null): OutboundEventType | null {
  switch (event) {
    case "visitor.added":
      return "VISITOR_ADDED";
    case "visitor.updated":
      return "VISITOR_UPDATED";
    case "check_in":
      return "CHECK_IN";
    case "check_out":
      return "CHECK_OUT";
    case "card.issued":
      return "CARD_ISSUED";
    case "card.returned":
      return "CARD_RETURNED";
    default:
      return null;
  }
}

async function executeLiveWrite(
  client: OdooWriteClient,
  eventType: OutboundEventType | null,
  record: Record<string, unknown> | null,
) {
  if (!eventType || !record) {
    throw new OdooApiError("Outbound payload is missing a supported event type", 400, false, "invalid_parameter");
  }

  const at = readString(record, "occurredAt") ?? readString(record, "at") ?? undefined;
  const reference = readString(record, "reference");
  const odooVisitorId =
    readString(record, "odooVisitorId") ??
    readNestedString(record, "visitor", "odooVisitorId");

  switch (eventType) {
    case "VISITOR_ADDED": {
      if (!reference) {
        throw new OdooApiError("Visitor addition requires a request reference", 400, false, "invalid_parameter");
      }
      const visitor = asRecord(record.visitor) ?? {};
      const name = readString(visitor, "name");
      if (!name) {
        throw new OdooApiError("Visitor addition requires a name", 400, false, "invalid_parameter");
      }
      const externalRef =
        readString(record, "externalRef") ??
        readString(visitor, "externalRef") ??
        readString(record, "requestVisitorId");
      return client.addVisitor(reference, {
        name,
        company: readString(visitor, "company"),
        designation: readString(visitor, "designation"),
        phone: readString(visitor, "phone"),
        email: readString(visitor, "email"),
        tag_number: readString(visitor, "tagNumber"),
        laptop_model: readString(visitor, "laptopModel"),
        serial_number: readString(visitor, "serialNumber"),
        external_ref: externalRef,
      });
    }
    case "VISITOR_UPDATED": {
      if (!odooVisitorId) {
        throw new OdooApiError("Visitor update requires an Odoo visitor id", 400, false, "invalid_parameter");
      }
      const patch = asRecord(record.patch) ?? {};
      return client.updateVisitor(odooVisitorId, {
        designation: optionalPatch(patch, "designation"),
        phone: optionalPatch(patch, "phone"),
        email: optionalPatch(patch, "email"),
        tag_number: optionalPatch(patch, "tag_number"),
        laptop_model: optionalPatch(patch, "laptop_model"),
        serial_number: optionalPatch(patch, "serial_number"),
        external_ref: optionalPatch(patch, "external_ref"),
      });
    }
    case "CHECK_IN": {
      if (!odooVisitorId) {
        throw new OdooApiError("Check-in requires an Odoo visitor id", 400, false, "invalid_parameter");
      }
      return client.checkIn(odooVisitorId, at ? { at } : {});
    }
    case "CHECK_OUT": {
      if (!odooVisitorId) {
        throw new OdooApiError("Check-out requires an Odoo visitor id", 400, false, "invalid_parameter");
      }
      return client.checkOut(odooVisitorId, at ? { at } : {});
    }
    case "CARD_ISSUED": {
      if (!odooVisitorId) {
        throw new OdooApiError("Card issuance requires an Odoo visitor id", 400, false, "invalid_parameter");
      }
      const cardNumber = readString(record, "cardNumber");
      if (!cardNumber) {
        throw new OdooApiError("Card issuance requires a card number", 400, false, "invalid_parameter");
      }
      const holderName = readString(record, "holderName") ?? undefined;
      return client.issueCard(odooVisitorId, {
        card_number: cardNumber,
        ...(holderName ? { holder_name: holderName } : {}),
        ...(at ? { at } : {}),
      });
    }
    case "CARD_RETURNED": {
      if (!odooVisitorId) {
        throw new OdooApiError("Card return requires an Odoo visitor id", 400, false, "invalid_parameter");
      }
      return client.returnCard(odooVisitorId, at ? { at } : {});
    }
    default: {
      const unreachable: never = eventType;
      throw new OdooApiError(`Unsupported outbound event ${unreachable}`, 400, false, "invalid_parameter");
    }
  }
}

function optionalPatch(
  patch: Record<string, unknown>,
  key: string,
): string | null | undefined {
  if (!(key in patch)) {
    return undefined;
  }
  const value = patch[key];
  if (value === null) {
    return null;
  }
  if (typeof value === "string") {
    return value;
  }
  return undefined;
}
