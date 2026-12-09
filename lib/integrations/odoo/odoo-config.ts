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

export function isOdooConfigured(): boolean {
  return Boolean(getOdooBaseUrl() && getOdooApiToken());
}
