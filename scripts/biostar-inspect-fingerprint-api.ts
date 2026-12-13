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
  const { createBioStarClient, clearBioStarSessionCache } = await import(
    "../lib/integrations/biostar/biostar-client"
  );

  clearBioStarSessionCache();
  const client = createBioStarClient();
  await client.authenticate();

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
    throw new Error("no session");
  }

  async function probe(method: string, path: string, body?: unknown) {
    const url = new URL(`${prefix}${path}`.replace(/^\//, ""), `${base}/`);
    const res = await fetchImpl(url, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "bs-session-id": sessionId!,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return {
      method,
      path,
      status: res.status,
      body: text.slice(0, 800),
    };
  }

  const user = await client.getUser("910465027");

  const results = {
    userFingerprintFields: {
      userId: user?.userId,
      // Never log template bytes if present — only keys/presence
      hasCards: (user?.cards.length ?? 0) > 0,
      rawKeysHint: "see fingerprintPresence",
    },
    probes: [
      await probe("GET", "/devices?limit=20&offset=0"),
      await probe("GET", "/setting"),
      await probe("GET", "/settings"),
      await probe("GET", "/server_matching"),
      await probe("POST", "/server_matching/identify_finger", {}),
      await probe("GET", "/users/910465027"),
      // Documented attach shape with empty templates — expect validation error, not invent bytes
      await probe("PUT", "/users/910465027", {
        User: {
          fingerprint_templates: [
            {
              finger_mask: "1",
              template0: "",
              template1: "",
            },
          ],
        },
      }),
    ],
  };

  // Re-fetch user and report fingerprint-related keys without values
  const reloadRes = await probe("GET", "/users/910465027");
  let fingerprintPresence: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(reloadRes.body) as {
      User?: Record<string, unknown>;
    };
    const u = parsed.User ?? {};
    fingerprintPresence = {
      keys: Object.keys(u),
      fingerprint_templates_type: typeof u.fingerprint_templates,
      fingerprint_templates_isArray: Array.isArray(u.fingerprint_templates),
      credentials_type: typeof u.credentials,
      disabled: u.disabled,
    };
  } catch {
    fingerprintPresence = { parseError: true };
  }

  console.log(
    JSON.stringify({ ok: true, results, fingerprintPresence }, null, 2),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
