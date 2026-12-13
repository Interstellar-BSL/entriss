import {
  getOdooAccessRequestsPath,
  getOdooBaseUrl,
  getOdooPageSize,
  getOdooReadToken,
  isOdooConfigured,
} from "./odoo-config";
import type { OdooAccessRequestDto, OdooImportIssue } from "./odoo-dto";
import { lagosCalendarDayToUtcRange, parseOdooDateTime } from "./odoo-dates";
import { OdooApiError } from "./odoo-errors";
import { parseOdooAccessRequest, parseOdooAccessRequestPage } from "./odoo-validate";

const MAX_ATTEMPTS = 3;
const MAX_PAGES = 1000;
const MAX_LIMIT = 1000;

export type OdooListQuery = {
  /** Service Request ID. Sent as `ref`. Case-sensitive. */
  ref?: string;
  /** UTC date or date-time. Compared to the access start. */
  dateFrom?: string;
  /** UTC date or date-time. A date alone is 23:59:59 that day on the server. */
  dateTo?: string;
  /** Requests/visitors changed at or after this time (API v2.0 incremental sync). */
  updatedSince?: string;
  limit?: number;
  offset?: number;
};

export type OdooClientConfig = {
  baseUrl: string;
  apiToken: string;
  accessRequestsPath: string;
  pageSize?: number;
};

export type OdooAccessRequestPage = {
  count: number;
  total: number | null;
  limit: number;
  offset: number;
  requests: OdooAccessRequestDto[];
  rejected: Array<{ index: number; issues: OdooImportIssue[] }>;
};

export type OdooApprovedAccessRequestCollection = {
  requests: OdooAccessRequestDto[];
  /** Records the page parser rejected, one issue list per record. */
  rejected: OdooImportIssue[][];
};

export type OdooClient = {
  listApprovedAccessRequests(query?: OdooListQuery): Promise<OdooAccessRequestPage>;
  listAllApprovedAccessRequests(
    query?: Omit<OdooListQuery, "offset">,
  ): Promise<OdooAccessRequestDto[]>;
  collectApprovedAccessRequests(
    query?: Omit<OdooListQuery, "offset">,
  ): Promise<OdooApprovedAccessRequestCollection>;
  getAccessRequestByReference(
    reference: string,
  ): Promise<OdooAccessRequestDto | null>;
  listAccessRequestsByDateRange(
    dateFrom: string,
    dateTo: string,
  ): Promise<OdooAccessRequestDto[]>;
  listAccessRequestsForLagosDay(day: string): Promise<OdooAccessRequestDto[]>;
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

function clampLimit(value: number | undefined, fallback: number) {
  const limit = value ?? fallback;
  if (!Number.isFinite(limit) || limit < 1) {
    return fallback;
  }
  return Math.min(Math.floor(limit), MAX_LIMIT);
}

function assertQueryDate(value: string, name: string) {
  if (!parseOdooDateTime(value)) {
    throw new OdooApiError(
      `${name} is not a UTC date or date-time`,
      null,
      false,
      "INVALID_DATE",
    );
  }
}

function buildUrl(config: OdooClientConfig, query: OdooListQuery) {
  const path = config.accessRequestsPath.startsWith("http")
    ? config.accessRequestsPath
    : new URL(
        config.accessRequestsPath.replace(/^\//, ""),
        config.baseUrl.endsWith("/") ? config.baseUrl : `${config.baseUrl}/`,
      ).toString();
  const url = new URL(path);
  const limit = clampLimit(query.limit, config.pageSize ?? 100);
  const offset = query.offset && query.offset > 0 ? Math.floor(query.offset) : 0;
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  if (query.ref) {
    url.searchParams.set("ref", query.ref);
  }
  if (query.dateFrom) {
    assertQueryDate(query.dateFrom, "date_from");
    url.searchParams.set("date_from", query.dateFrom);
  }
  if (query.dateTo) {
    assertQueryDate(query.dateTo, "date_to");
    url.searchParams.set("date_to", query.dateTo);
  }
  if (query.updatedSince) {
    assertQueryDate(query.updatedSince, "updated_since");
    url.searchParams.set("updated_since", query.updatedSince);
  }
  return { url, limit, offset };
}

async function readErrorBody(response: Response): Promise<{
  code: string | null;
  message: string | null;
}> {
  try {
    const body = (await response.json()) as { error?: unknown; message?: unknown };
    return {
      code: typeof body.error === "string" ? body.error : null,
      message: typeof body.message === "string" ? body.message : null,
    };
  } catch {
    return { code: null, message: null };
  }
}

function isRetryable(status: number, errorCode: string | null) {
  if (errorCode === "token_not_configured" || errorCode === "invalid_token" || errorCode === "missing_token") {
    return false;
  }
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function requestJson(
  url: URL,
  token: string,
  fetchImpl: typeof fetch,
  wait: (ms: number) => Promise<void>,
): Promise<unknown> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
    } catch {
      if (attempt === MAX_ATTEMPTS) {
        throw new OdooApiError(
          "Odoo request failed before a response was received",
          null,
          true,
          "NETWORK",
        );
      }
      await wait(retryDelay(attempt));
      continue;
    }

    if (response.ok) {
      const text = await response.text();
      if (!text.trim()) {
        throw new OdooApiError(
          "Odoo returned an empty response",
          response.status,
          false,
          "INVALID_JSON",
        );
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new OdooApiError(
          "Odoo returned a response that was not JSON",
          response.status,
          false,
          "INVALID_JSON",
        );
      }
    }

    const details = await readErrorBody(response);
    const retryable = isRetryable(response.status, details.code);
    if (!retryable || attempt === MAX_ATTEMPTS) {
      throw new OdooApiError(
        details.message ?? `Odoo request failed with status ${response.status}`,
        response.status,
        retryable,
        details.code ?? "ODOO_HTTP_ERROR",
      );
    }
    await wait(retryDelay(attempt, response));
  }

  throw new OdooApiError("Odoo request failed", null, true, "NETWORK");
}

function toPage(body: unknown, limit: number): OdooAccessRequestPage {
  const parsed = parseOdooAccessRequestPage(body);
  if (!parsed) {
    throw new OdooApiError(
      "Odoo response was not a page of access requests",
      200,
      false,
      "INVALID_ENVELOPE",
    );
  }

  const requests: OdooAccessRequestDto[] = [];
  const rejected: OdooAccessRequestPage["rejected"] = [];
  parsed.records.forEach((record, index) => {
    const result = parseOdooAccessRequest(record);
    if (!result.dto) {
      rejected.push({ index, issues: result.issues });
      return;
    }
    requests.push(result.dto);
  });

  return {
    count: parsed.count,
    total: parsed.total,
    limit: parsed.limit > 0 ? parsed.limit : limit,
    offset: parsed.offset,
    requests,
    rejected,
  };
}

export function createOdooClient(options: {
  config: OdooClientConfig;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}): OdooClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const wait = options.sleep ?? sleep;
  const config = options.config;

  async function listApprovedAccessRequests(
    query: OdooListQuery = {},
  ): Promise<OdooAccessRequestPage> {
    const { url, limit } = buildUrl(config, query);
    const body = await requestJson(url, config.apiToken, fetchImpl, wait);
    return toPage(body, limit);
  }

  async function collectApprovedAccessRequests(
    query: Omit<OdooListQuery, "offset"> = {},
  ): Promise<OdooApprovedAccessRequestCollection> {
    const requests: OdooAccessRequestDto[] = [];
    const rejected: OdooImportIssue[][] = [];
    const seen = new Set<string>();
    let offset = 0;

    for (let pageIndex = 0; pageIndex < MAX_PAGES; pageIndex += 1) {
      const page = await listApprovedAccessRequests({ ...query, offset });
      for (const item of page.rejected) {
        rejected.push(item.issues);
      }
      for (const request of page.requests) {
        const key = request.reference ?? `id:${request.id}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        requests.push(request);
      }
      offset += page.count;
      const finished =
        page.count === 0 ||
        (page.total !== null && offset >= page.total) ||
        (page.total === null && page.count < page.limit);
      if (finished) {
        return { requests, rejected };
      }
    }

    throw new OdooApiError(
      "Odoo pagination exceeded the page limit",
      null,
      false,
      "PAGE_LIMIT",
    );
  }

  async function listAllApprovedAccessRequests(
    query: Omit<OdooListQuery, "offset"> = {},
  ): Promise<OdooAccessRequestDto[]> {
    const collected = await collectApprovedAccessRequests(query);
    return collected.requests;
  }

  return {
    listApprovedAccessRequests,
    listAllApprovedAccessRequests,
    collectApprovedAccessRequests,
    async getAccessRequestByReference(reference) {
      const trimmed = reference.trim();
      if (!trimmed) {
        return null;
      }
      const page = await listApprovedAccessRequests({
        ref: trimmed,
        limit: 1,
        offset: 0,
      });
      return page.requests.find((request) => request.reference === trimmed) ?? null;
    },
    listAccessRequestsByDateRange(dateFrom, dateTo) {
      return listAllApprovedAccessRequests({ dateFrom, dateTo });
    },
    listAccessRequestsForLagosDay(day) {
      const range = lagosCalendarDayToUtcRange(day);
      return listAllApprovedAccessRequests(range);
    },
  };
}

export function getOdooClient(): OdooClient {
  if (!isOdooConfigured()) {
    throw new OdooApiError(
      "Odoo is not configured",
      null,
      false,
      "NOT_CONFIGURED",
    );
  }
  return createOdooClient({
    config: {
      baseUrl: getOdooBaseUrl() as string,
      apiToken: getOdooReadToken() as string,
      accessRequestsPath: getOdooAccessRequestsPath(),
      pageSize: getOdooPageSize(),
    },
  });
}

export function listApprovedAccessRequests(query?: OdooListQuery) {
  return getOdooClient().listApprovedAccessRequests(query);
}

export function listAllApprovedAccessRequests(
  query?: Omit<OdooListQuery, "offset">,
) {
  return getOdooClient().listAllApprovedAccessRequests(query);
}

export function getAccessRequestByReference(reference: string) {
  return getOdooClient().getAccessRequestByReference(reference);
}

export function listAccessRequestsByDateRange(dateFrom: string, dateTo: string) {
  return getOdooClient().listAccessRequestsByDateRange(dateFrom, dateTo);
}

export function listAccessRequestsForLagosDay(day: string) {
  return getOdooClient().listAccessRequestsForLagosDay(day);
}
