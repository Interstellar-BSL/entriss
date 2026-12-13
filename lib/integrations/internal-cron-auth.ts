import { isOdooWriteConfigured } from "@/lib/integrations/odoo/odoo-config";

function readCronSecrets(): string[] {
  const candidates = [
    process.env.ODOO_SYNC_CRON_SECRET?.trim(),
    process.env.CRON_SECRET?.trim(),
  ].filter((value): value is string => Boolean(value));
  return [...new Set(candidates)];
}

/**
 * True when this host must not accept an unauthenticated resilience/cron call.
 * Includes production/Vercel deploys and any environment with Odoo write credentials.
 */
export function resilienceCronAuthRequired(): boolean {
  if (isOdooWriteConfigured()) {
    return true;
  }
  if (process.env.NODE_ENV === "production") {
    return true;
  }
  if (process.env.VERCEL === "1") {
    return true;
  }
  return false;
}

export function authorizeResilienceCron(request: Request): {
  authorized: boolean;
  reason: string | null;
} {
  const secrets = readCronSecrets();
  const header = request.headers.get("authorization");
  const required = resilienceCronAuthRequired();

  if (required && secrets.length === 0) {
    return {
      authorized: false,
      reason: "missing_cron_secret",
    };
  }

  if (secrets.length === 0) {
    return {
      authorized: process.env.NODE_ENV !== "production",
      reason: process.env.NODE_ENV !== "production" ? null : "missing_cron_secret",
    };
  }

  const authorized = secrets.some((secret) => header === `Bearer ${secret}`);
  return {
    authorized,
    reason: authorized ? null : "invalid_cron_secret",
  };
}