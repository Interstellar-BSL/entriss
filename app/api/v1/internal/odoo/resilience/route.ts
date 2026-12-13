import { error, success } from "@/lib/api/response";
import { authorizeResilienceCron } from "@/lib/integrations/internal-cron-auth";
import { runOdooResilienceWorker } from "@/lib/rack-centre/odoo-resilience-worker";

async function runResilience(request: Request) {
  const auth = authorizeResilienceCron(request);
  if (!auth.authorized) {
    const message =
      auth.reason === "missing_cron_secret"
        ? "Odoo resilience cron secret is not configured for this environment."
        : "Invalid Odoo resilience credentials";
    return error("UNAUTHORIZED", message, 401);
  }

  const result = await runOdooResilienceWorker();
  return success(result);
}

/**
 * Background Odoo resilience worker (P10).
 * Probes reachability, drains pending outbound events, resumes inbound sync.
 * Vercel Cron invokes GET; external schedulers may use POST with Bearer auth.
 */
export async function GET(request: Request) {
  return runResilience(request);
}

export async function POST(request: Request) {
  return runResilience(request);
}
