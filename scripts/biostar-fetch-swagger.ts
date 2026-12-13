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
  const { createBioStarFetch } = await import(
    "../lib/integrations/biostar/biostar-http"
  );
  const { getBioStarBaseUrl, getBioStarApiPrefix } = await import(
    "../lib/integrations/biostar/biostar-config"
  );

  const base = getBioStarBaseUrl()!;
  const prefix = getBioStarApiPrefix();
  const fetchImpl = createBioStarFetch();
  const loginRes = await fetchImpl(
    new URL(`${prefix}/login`.replace(/^\//, ""), `${base}/`),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        User: {
          login_id: process.env.BIOSTAR_LOGIN_ID,
          password: process.env.BIOSTAR_PASSWORD,
        },
      }),
    },
  );
  const sessionId = loginRes.headers.get("bs-session-id");
  if (!sessionId) {
    console.log(JSON.stringify({ ok: false, error: "no session" }));
    process.exit(1);
  }

  const paths = [
    "/api/docs",
    "/docs",
    "/api/swagger.json",
    "/v2/api-docs",
    "/api/cards",
  ];
  const results: Record<string, unknown> = {};
  for (const path of paths) {
    const url = new URL(path.replace(/^\//, ""), `${base}/`);
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "bs-session-id": sessionId,
      },
    });
    const text = await res.text();
    results[path] = {
      status: res.status,
      contentType: res.headers.get("content-type"),
      length: text.length,
      snippet: text.slice(0, 500),
      hasCardsPath: /\/cards/i.test(text),
      hasCsn: /csn/i.test(text),
      hasCardId: /card_id/i.test(text),
    };
  }

  // Also probe POST /cards schema via OPTIONS or a dry create that we expect to fail validation
  const createProbe = await fetchImpl(
    new URL(`${prefix}/cards`.replace(/^\//, ""), `${base}/`),
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "bs-session-id": sessionId,
      },
      body: JSON.stringify({
        Card: {
          card_type: { id: "0", type: "1" },
          // Intentionally omit card_id to learn required fields
        },
      }),
    },
  );
  results.createProbeMissingCardId = {
    status: createProbe.status,
    body: await createProbe.text(),
  };

  console.log(JSON.stringify({ ok: true, results }, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
