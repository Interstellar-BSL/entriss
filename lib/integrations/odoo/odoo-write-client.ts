import {
  getOdooAccessRequestBasePath,
  getOdooBaseUrl,
  getOdooWriteToken,
  isOdooWriteConfigured,
  requireOdooWriteToken,
} from "./odoo-config";
import { OdooApiError } from "./odoo-errors";
import { isRetryableOdooWrite } from "./odoo-write-errors";

const MAX_ATTEMPTS = 3;

export type OdooWriteVisitorPayload = {
  name: string;
  company?: string | null;
  designation?: string | null;
  phone?: string | null;
  email?: string | null;
  tag_number?: string | null;
  laptop_model?: string | null;
  serial_number?: string | null;
  external_ref?: string | null;
};

export type OdooVisitorPatchPayload = {
  designation?: string | null;
  phone?: string | null;
  email?: string | null;
  tag_number?: string | null;
  laptop_model?: string | null;
  serial_number?: string | null;
  external_ref?: string | null;
};

export type OdooWriteResult = {
  statusCode: number;
  changed: boolean;
  visitor: Record<string, unknown> | null;
  body: Record<string, unknown>;
};

export type OdooWriteClient = {
  addVisitor(reference: string, body: OdooWriteVisitorPayload): Promise<OdooWriteResult>;
  updateVisitor(visitorId: string, body: OdooVisitorPatchPayload): Promise<OdooWriteResult>;
  issueCard(
    visitorId: string,
    body: { card_number: string; holder_name?: string; at?: string },
  ): Promise<OdooWriteResult>;
  returnCard(visitorId: string, body: { at?: string }): Promise<OdooWriteResult>;
  checkIn(visitorId: string, body: { at?: string }): Promise<OdooWriteResult>;
  checkOut(visitorId: string, body: { at?: string }): Promise<OdooWriteResult>;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(), ms);
  });
}

function retryDelay(attempt: number, response?: Response) {
  const header = response?.headers.get("retry-after");
  const seconds = header ? Number(header) : Number.NaN;
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  return Math.min(250 * 2 ** (attempt - 1), 4_000);
}

function resolveUrl(baseUrl: string, basePath: string, suffix: string): URL {
  const root = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const path = `${basePath.replace(/^\//, "").replace(/\/$/, "")}/${suffix.replace(/^\//, "")}`;
  return new URL(path, root);
}

async function readJsonBody(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { raw: parsed };
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

function toWriteResult(statusCode: number, body: Record<string, unknown>): OdooWriteResult {
  const visitor =
    body.visitor && typeof body.visitor === "object" && !Array.isArray(body.visitor)
      ? (body.visitor as Record<string, unknown>)
      : null;
  return {
    statusCode,
    changed: body.changed === true,
    visitor,
    body,
  };
}

async function requestWrite(
  url: URL,
  token: string,
  method: "POST" | "PATCH",
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch,
  wait: (ms: number) => Promise<void>,
): Promise<OdooWriteResult> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    } catch {
      if (attempt === MAX_ATTEMPTS) {
        throw new OdooApiError(
          "Odoo write failed before a response was received",
          null,
          true,
          "NETWORK",
        );
      }
      await wait(retryDelay(attempt));
      continue;
    }

    const body = await readJsonBody(response);
    if (response.ok || response.status === 201) {
      return toWriteResult(response.status, body);
    }

    const code = typeof body.error === "string" ? body.error : null;
    const message =
      typeof body.message === "string"
        ? body.message
        : `Odoo write failed with status ${response.status}`;
    const retryable = isRetryableOdooWrite(response.status, code);
    if (!retryable || attempt === MAX_ATTEMPTS) {
      throw new OdooApiError(message, response.status, retryable, code ?? "ODOO_HTTP_ERROR");
    }
    await wait(retryDelay(attempt, response));
  }

  throw new OdooApiError("Odoo write failed", null, true, "NETWORK");
}

export function createOdooWriteClient(options: {
  baseUrl: string;
  writeToken: string;
  accessRequestBasePath?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}): OdooWriteClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const wait = options.sleep ?? sleep;
  const basePath = options.accessRequestBasePath ?? "/api/access_request";
  const token = options.writeToken;

  const call = (suffix: string, method: "POST" | "PATCH", payload: Record<string, unknown>) =>
    requestWrite(
      resolveUrl(options.baseUrl, basePath, suffix),
      token,
      method,
      payload,
      fetchImpl,
      wait,
    );

  return {
    addVisitor(reference, body) {
      return call(
        `${encodeURIComponent(reference)}/visitors`,
        "POST",
        body as unknown as Record<string, unknown>,
      );
    },
    updateVisitor(visitorId, body) {
      return call(
        `visitors/${encodeURIComponent(visitorId)}`,
        "PATCH",
        body as unknown as Record<string, unknown>,
      );
    },
    issueCard(visitorId, body) {
      return call(`visitors/${encodeURIComponent(visitorId)}/card`, "POST", body);
    },
    returnCard(visitorId, body) {
      return call(`visitors/${encodeURIComponent(visitorId)}/card/return`, "POST", body);
    },
    checkIn(visitorId, body) {
      return call(`visitors/${encodeURIComponent(visitorId)}/check_in`, "POST", body);
    },
    checkOut(visitorId, body) {
      return call(`visitors/${encodeURIComponent(visitorId)}/check_out`, "POST", body);
    },
  };
}

export function getOdooWriteClient(): OdooWriteClient {
  if (!isOdooWriteConfigured()) {
    requireOdooWriteToken();
    throw new OdooApiError(
      "Odoo write is not configured",
      null,
      false,
      "NOT_CONFIGURED",
    );
  }
  return createOdooWriteClient({
    baseUrl: getOdooBaseUrl() as string,
    writeToken: getOdooWriteToken() as string,
    accessRequestBasePath: getOdooAccessRequestBasePath(),
  });
}

/** Extract Odoo visitor id from a write response visitor object. */
export function readReturnedOdooVisitorId(visitor: Record<string, unknown> | null): string | null {
  if (!visitor) {
    return null;
  }
  const id = visitor.id;
  if (typeof id === "number" && Number.isFinite(id)) {
    return String(id);
  }
  if (typeof id === "string" && id.trim()) {
    return id.trim();
  }
  return null;
}

export function readReturnedExternalRef(visitor: Record<string, unknown> | null): string | null {
  if (!visitor) {
    return null;
  }
  const value = visitor.external_ref;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
