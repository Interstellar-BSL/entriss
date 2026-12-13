export type BioStarMode = "off" | "simulated" | "live";

function readEnv(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key]?.trim();
    if (value) {
      return value;
    }
  }
  return undefined;
}

function maskSecret(value: string | undefined): string {
  return value ? "(set)" : "(not set)";
}

export function getBioStarBaseUrl(): string | undefined {
  const raw = readEnv("BIOSTAR_BASE_URL");
  if (!raw) {
    return undefined;
  }
  return raw.replace(/\/+$/, "");
}

export function getBioStarLoginId(): string | undefined {
  return readEnv("BIOSTAR_LOGIN_ID");
}

export function getBioStarPassword(): string | undefined {
  return readEnv("BIOSTAR_PASSWORD");
}

export function getBioStarApiPrefix(): string {
  const prefix = readEnv("BIOSTAR_API_PREFIX") ?? "/api";
  return prefix.startsWith("/") ? prefix.replace(/\/+$/, "") || "/api" : `/${prefix.replace(/\/+$/, "")}`;
}

export function getBioStarUserGroupId(): number {
  const raw = Number(readEnv("BIOSTAR_USER_GROUP_ID") ?? "1");
  if (!Number.isFinite(raw) || raw < 1) {
    return 1;
  }
  return Math.floor(raw);
}

export function getBioStarMode(): BioStarMode {
  const raw = (readEnv("BIOSTAR_MODE") ?? "off").toLowerCase();
  if (raw === "live" || raw === "simulated" || raw === "off") {
    return raw;
  }
  return "off";
}

/** Lab self-signed BioStar certs only. Must stay false for production. */
export function isBioStarTlsInsecure(): boolean {
  const raw = (readEnv("BIOSTAR_TLS_INSECURE") ?? "").toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

export function getBioStarRequestTimeoutMs(): number {
  const raw = Number(readEnv("BIOSTAR_TIMEOUT_MS") ?? "15000");
  if (!Number.isFinite(raw) || raw < 1000) {
    return 15_000;
  }
  return Math.min(Math.floor(raw), 60_000);
}

export function getBioStarSyncOrganizationId(): string | undefined {
  return readEnv("BIOSTAR_SYNC_ORGANIZATION_ID");
}

export function isBioStarConfigured(): boolean {
  return Boolean(getBioStarBaseUrl() && getBioStarLoginId() && getBioStarPassword());
}

export function isBioStarLiveEnabled(): boolean {
  return getBioStarMode() === "live" && isBioStarConfigured();
}

export function getBioStarConfigSummary() {
  const baseUrl = getBioStarBaseUrl() ?? "(not set)";
  return {
    configured: isBioStarConfigured(),
    mode: getBioStarMode(),
    liveEnabled: isBioStarLiveEnabled(),
    baseUrl,
    apiPrefix: getBioStarApiPrefix(),
    loginId: getBioStarLoginId() ? "(set)" : "(not set)",
    password: maskSecret(getBioStarPassword()),
    userGroupId: getBioStarUserGroupId(),
    tlsInsecure: isBioStarTlsInsecure(),
    timeoutMs: getBioStarRequestTimeoutMs(),
  };
}
