import {
  PREMBLY_BASE_URL,
  PREMBLY_NIN_BASIC_PATH,
  isNinShape,
  readPremblyOutcome,
  type PremblyOutcomeInput,
  type PremblyTransport,
  readPremblyVerifiedName,
type PremblyVerifiedName,
} from "@/lib/rack-centre/identity";

export interface PremblyNinBasicResult extends PremblyOutcomeInput {
  transport: PremblyTransport;
  sent: boolean;
  verifiedName?: PremblyVerifiedName | null;
}

export interface PremblyNinBasicOptions {
  fetchImpl?: typeof fetch;
  apiKey?: string;
  timeoutMs?: number;
}

function emptyResult(transport: PremblyTransport, httpStatus = 0): PremblyNinBasicResult {
  return {
    httpStatus,
    responseCode: null,
    verificationStatus: null,
    reference: null,
    transport,
    sent: false,
  };
}

function isTimeout(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }
  const name = "name" in error && typeof error.name === "string" ? error.name : "";
  return name === "TimeoutError" || name === "AbortError";
}

function isPublicKey(key: string) {
  return key.startsWith("pk_") || key.startsWith("test_pk_") || key.startsWith("live_pk_");
}

/** True when a server secret is present. A public publishable key is not a connection. */
export function isPremblyServerConfigured(): boolean {
  const key = (process.env.PREMBLY_API_KEY ?? "").trim();
  return Boolean(key) && !isPublicKey(key);
}

/** Host only. The API key is never included. */
export function premblyEndpointHost(): string {
  const base = process.env.PREMBLY_BASE_URL?.trim() || PREMBLY_BASE_URL;
  try {
    return new URL(base).host;
  } catch {
    return "unrecognized host";
  }
}

/**
 * Server-side NIN Basic call.
 * The number is sent in the request body and is not returned.
 * Provider record fields are discarded by readPremblyOutcome.
 */
export async function verifyNinBasic(
  number: string,
  options: PremblyNinBasicOptions = {},
): Promise<PremblyNinBasicResult> {
  if (!isNinShape(number)) {
    return emptyResult("unexpected");
  }

  const key = (options.apiKey ?? process.env.PREMBLY_API_KEY ?? "").trim();
  if (!key || isPublicKey(key)) {
    return emptyResult("unexpected");
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const base = process.env.PREMBLY_BASE_URL?.trim() || PREMBLY_BASE_URL;
  try {
    const response = await fetchImpl(new URL(PREMBLY_NIN_BASIC_PATH, base), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": key,
      },
      body: JSON.stringify({ number }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    const outcome = readPremblyOutcome(parsed);
    const verifiedName = readPremblyVerifiedName(parsed);
    const transport: PremblyTransport =
      response.status >= 500 || response.status === 429
        ? "outage"
        : parsed && typeof parsed === "object"
          ? "completed"
          : "unexpected";
          return {
            ...outcome,
            httpStatus: response.status,
            transport,
            sent: true,
            verifiedName,
          };
  } catch (error) {
    return emptyResult(isTimeout(error) ? "timeout" : "outage");
  }
}
