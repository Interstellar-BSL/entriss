export const ODOO_APPROVED_ACCESS_REQUESTS_PATH = "/api/access_request/approved";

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

export function getOdooApiToken(): string | undefined {
  return readEnv("ODOO_API_TOKEN");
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

export function getOdooPageSize(): number {
  const raw = Number(readEnv("ODOO_PAGE_SIZE"));
  if (!Number.isFinite(raw) || raw < 1) {
    return DEFAULT_PAGE_LIMIT;
  }
  return Math.min(Math.floor(raw), MAX_PAGE_LIMIT);
}

export function isOdooConfigured(): boolean {
  return Boolean(getOdooBaseUrl() && getOdooApiToken());
}
