import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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
  const { createBioStarClient, clearBioStarSessionCache } = await import(
    "../lib/integrations/biostar/biostar-client"
  );
  const { createBioStarFetch } = await import(
    "../lib/integrations/biostar/biostar-http"
  );
  const {
    getBioStarBaseUrl,
    getBioStarApiPrefix,
    isBioStarLiveEnabled,
  } = await import("../lib/integrations/biostar/biostar-config");

  if (!isBioStarLiveEnabled()) {
    console.log(JSON.stringify({ ok: false, error: "live mode required" }));
    process.exit(1);
  }

  clearBioStarSessionCache();
  const client = createBioStarClient();
  await client.authenticate();

  const base = getBioStarBaseUrl()!;
  const prefix = getBioStarApiPrefix();
  const fetchImpl = createBioStarFetch();

  // Session from client cache is not exported — re-login via probe paths using client methods where possible.
  const user = await client.getUser("910465027");

  // Probe card-related endpoints with authenticated session by going through login again
  // and using raw fetch with the same TLS agent.
  const loginId = process.env.BIOSTAR_LOGIN_ID!;
  const password = process.env.BIOSTAR_PASSWORD!;
  const loginRes = await fetchImpl(new URL(`${prefix}/login`.replace(/^\//, ""), `${base}/`), {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ User: { login_id: loginId, password } }),
  });
  const sessionId =
    loginRes.headers.get("bs-session-id") ??
    loginRes.headers.get("bs_session_id");

  async function get(path: string) {
    const url = new URL(`${prefix}${path}`.replace(/^\//, ""), `${base}/`);
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...(sessionId ? { "bs-session-id": sessionId } : {}),
      },
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* keep text */
    }
    return { status: res.status, body };
  }

  const swaggerCandidates = [
    "/api/docs",
    "/docs",
    "/swagger",
    "/api/swagger.json",
    "/v2/api-docs",
  ];
  const swaggerHits: Array<{ path: string; status: number; snippet: string }> = [];
  for (const path of swaggerCandidates) {
    const url = new URL(path.replace(/^\//, ""), `${base}/`);
    try {
      const res = await fetchImpl(url, { method: "GET", headers: { Accept: "*/*" } });
      const text = await res.text();
      swaggerHits.push({
        path,
        status: res.status,
        snippet: text.slice(0, 200).replace(/\s+/g, " "),
      });
    } catch (e) {
      swaggerHits.push({
        path,
        status: 0,
        snippet: String(e),
      });
    }
  }

  const cardTypes = await get("/cards/types");
  const cards = await get("/cards?limit=5&offset=0");
  const unassigned = await get("/cards/unassigned?limit=5&offset=0");

  console.log(
    JSON.stringify(
      {
        ok: true,
        userCards: user?.cards ?? null,
        userExpiry: user?.expiryDatetime ?? null,
        swaggerHits,
        cardTypes,
        cards,
        unassigned,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
