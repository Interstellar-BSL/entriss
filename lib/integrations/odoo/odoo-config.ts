export const ODOO_APPROVED_ACCESS_REQUESTS_PATH = "/api/access_request/approved";
export const ODOO_ACCESS_REQUEST_BASE_PATH = "/api/access_request";

/** Overlap applied before the stored inbound watermark when calling updated_since. */
export const ODOO_INBOUND_OVERLAP_MS = 5 * 60_000;

/** Rack Centre limit: poll approved requests no more than once per minute. */
export const ODOO_MIN_POLL_INTERVAL_MS = 60_000;

const DEFAULT_PAGE_LIMIT = 100;
const MAX_PAGE_LIMIT = 1000;

function readEnv(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key]?.trim();
    if (value) {
      return value;
    }
  }
  return undefined;
}

export function getOdooBaseUrl(): string | undefined {
  return readEnv("ODOO_BASE_URL");
}

/**
 * Legacy single token. Prefer ODOO_READ_TOKEN / ODOO_WRITE_TOKEN.
 * Kept so existing deployments keep working without an immediate env change.
 */
export function getOdooApiToken(): string | undefined {
  return readEnv("ODOO_API_TOKEN");
}

/** Token used for inbound GET. Falls back to ODOO_API_TOKEN. */
export function getOdooReadToken(): string | undefined {
  return readEnv("ODOO_READ_TOKEN", "ODOO_API_TOKEN");
}

/**
 * Token used for outbound writes.
 * Does not fall back to the read token — a missing write token must fail clearly in LIVE mode.
 */
export function getOdooWriteToken(): string | undefined {
  return readEnv("ODOO_WRITE_TOKEN");
}

export function getOdooSyncOrganizationId(): string | undefined {
  return readEnv("ODOO_SYNC_ORGANIZATION_ID");
}

/**
 * Official path is `/api/access_request/approved`.
 * `ODOO_ACCESS_REQUESTS_PATH` overrides it when a host mounts the module elsewhere.
 */
export function getOdooAccessRequestsPath(): string {
  return readEnv("ODOO_ACCESS_REQUESTS_PATH") ?? ODOO_APPROVED_ACCESS_REQUESTS_PATH;
}

/** Base path for write operations (`/api/access_request`). */
export function getOdooAccessRequestBasePath(): string {
  const approved = getOdooAccessRequestsPath();
  if (approved.endsWith("/approved")) {
    return approved.slice(0, -"/approved".length) || ODOO_ACCESS_REQUEST_BASE_PATH;
  }
  return ODOO_ACCESS_REQUEST_BASE_PATH;
}

export function getOdooPageSize(): number {
  const raw = Number(readEnv("ODOO_PAGE_SIZE"));
  if (!Number.isFinite(raw) || raw < 1) {
    return DEFAULT_PAGE_LIMIT;
  }
  return Math.min(Math.floor(raw), MAX_PAGE_LIMIT);
}

export function isOdooConfigured(): boolean {
  return Boolean(getOdooBaseUrl() && getOdooReadToken());
}

export function isOdooWriteConfigured(): boolean {
  return Boolean(getOdooBaseUrl() && getOdooWriteToken());
}

/**
 * Explicit gate for one-off LIVE outbound ops while org mode stays SIMULATED.
 * Set ODOO_AUTHORIZED_LIVE_OPS=1 for controlled staging validation only.
 */
export function isAuthorizedLiveOutboundEnabled(): boolean {
  const value = readEnv("ODOO_AUTHORIZED_LIVE_OPS")?.toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

export function requireOdooWriteToken(): string {
  const token = getOdooWriteToken();
  if (!token) {
    throw new Error(
      "ODOO_WRITE_TOKEN is not configured. Live outbound writes require a dedicated write token.",
    );
  }
  return token;
}
