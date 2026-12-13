import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  clearBioStarSessionCache,
  createBioStarClient,
} from "../lib/integrations/biostar/biostar-client";
import { getBioStarConfigSummary } from "../lib/integrations/biostar/biostar-config";

function loadEnvFile() {
  const envPath = resolve(process.cwd(), ".env");
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

async function main() {
  loadEnvFile();
  const summary = getBioStarConfigSummary();
  console.log(
    JSON.stringify({
      configured: summary.configured,
      mode: summary.mode,
      baseUrl: summary.baseUrl,
      tlsInsecure: summary.tlsInsecure,
      loginIdConfigured: summary.loginId === "(set)",
      passwordConfigured: summary.password === "(set)",
    }),
  );

  clearBioStarSessionCache();
  const client = createBioStarClient();
  const session = await client.authenticate();
  console.log(
    JSON.stringify({
      loginOk: Boolean(session.sessionId),
      sessionIdPresent: Boolean(session.sessionId),
      sessionIdLength: session.sessionId.length,
    }),
  );

  const users = await client.listUsers({ limit: 1, offset: 0 });
  console.log(JSON.stringify({ usersListOk: true, rowCount: users.length }));

  const health = await client.healthCheck();
  console.log(JSON.stringify({ healthOk: health.ok, message: health.message }));
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      code: error && typeof error === "object" && "code" in error ? error.code : null,
    }),
  );
  process.exit(1);
});
