import {
  getGraphClientId,
  getGraphClientSecret,
  getGraphTenantId,
  isGraphConfigured,
  logGraphConfigOnce,
} from "./graph-config";

const GRAPH_SCOPE = "https://graph.microsoft.com/.default";
const TOKEN_REFRESH_BUFFER_MS = 60_000;

interface TokenCache {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: TokenCache | null = null;
let inflightTokenRequest: Promise<string> | null = null;

export class GraphAuthError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly aadsts?: string;
  readonly correlationId?: string;

  constructor(
    message: string,
    details?: {
      status?: number;
      code?: string;
      aadsts?: string;
      correlationId?: string;
    },
  ) {
    super(message);
    this.name = "GraphAuthError";
    this.status = details?.status;
    this.code = details?.code;
    this.aadsts = details?.aadsts;
    this.correlationId = details?.correlationId;
  }
}

interface TokenErrorBody {
  error?: unknown;
  error_description?: unknown;
  correlation_id?: unknown;
}

function tokenFailureHint(code?: string, aadsts?: string) {
  if (aadsts === "AADSTS7000215" || code === "invalid_client") {
    return "Update GRAPH_CLIENT_SECRET or AZURE_CLIENT_SECRET with the secret value, not the secret ID, from the same app registration.";
  }
  if (aadsts === "AADSTS7000222") {
    return "The client secret has expired. Create a new secret and update GRAPH_CLIENT_SECRET or AZURE_CLIENT_SECRET.";
  }
  if (aadsts === "AADSTS700016") {
    return "The application was not found in this tenant. Check GRAPH_TENANT_ID and GRAPH_CLIENT_ID, or the AZURE_ aliases.";
  }
  if (aadsts === "AADSTS90002" || aadsts === "AADSTS900023") {
    return "The tenant identifier was rejected. Check GRAPH_TENANT_ID or AZURE_TENANT_ID.";
  }
  return undefined;
}

/** Microsoft's token error, without the request or any credential. */
export function describeGraphTokenFailure(status: number, responseText: string) {
  let parsed: TokenErrorBody | null = null;
  try {
    const value = JSON.parse(responseText) as unknown;
    if (value && typeof value === "object") {
      parsed = value as TokenErrorBody;
    }
  } catch {
    parsed = null;
  }

  const code = typeof parsed?.error === "string" ? parsed.error : undefined;
  const rawDescription =
    typeof parsed?.error_description === "string" ? parsed.error_description : "";
  const description = rawDescription.split(/Trace ID:/i)[0]?.replace(/\s+/g, " ").trim().slice(0, 300);
  const aadsts = rawDescription.match(/AADSTS\d+/)?.[0];
  const correlationId =
    typeof parsed?.correlation_id === "string" ? parsed.correlation_id : undefined;
  const hint = tokenFailureHint(code, aadsts);

  const parts = [`Graph token request failed (${status})`];
  if (description) {
    parts.push(description);
  } else if (code) {
    parts.push(code);
  } else {
    parts.push("Microsoft did not return a token error");
  }
  if (hint && !description?.includes(hint)) {
    parts.push(hint);
  }
  if (correlationId) {
    parts.push(`Correlation ID ${correlationId}`);
  }

  return {
    message: parts.join(". "),
    status,
    code,
    aadsts,
    correlationId,
    description: description || undefined,
  };
}

async function fetchGraphToken(): Promise<string> {
  logGraphConfigOnce();

  const tenantId = getGraphTenantId();
  const clientId = getGraphClientId();
  const clientSecret = getGraphClientSecret();

  if (!tenantId || !clientId || !clientSecret) {
    throw new GraphAuthError(
      "Microsoft Graph is not configured. Set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, and GRAPH_SENDER_EMAIL.",
    );
  }

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: GRAPH_SCOPE,
    grant_type: "client_credentials",
  });

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const responseText = await response.text();

  if (!response.ok) {
    const failure = describeGraphTokenFailure(response.status, responseText);
    console.error("[EMAIL:ERROR] Graph token request failed", {
      status: failure.status,
      code: failure.code,
      aadsts: failure.aadsts,
      correlationId: failure.correlationId,
      description: failure.description,
    });
    throw new GraphAuthError(failure.message, failure);
  }

  let parsed: { access_token?: string; expires_in?: number };
  try {
    parsed = JSON.parse(responseText) as {
      access_token?: string;
      expires_in?: number;
    };
  } catch {
    throw new GraphAuthError("Graph token response was not valid JSON", {
      status: response.status,
    });
  }

  if (!parsed.access_token) {
    throw new GraphAuthError("Graph token response missing access_token", {
      status: response.status,
    });
  }

  const expiresInMs = (parsed.expires_in ?? 3600) * 1000;
  cachedToken = {
    accessToken: parsed.access_token,
    expiresAt: Date.now() + expiresInMs,
  };

  return parsed.access_token;
}

export async function getGraphToken(): Promise<string> {
  if (!isGraphConfigured()) {
    throw new GraphAuthError("Microsoft Graph is not configured");
  }

  if (cachedToken && cachedToken.expiresAt - TOKEN_REFRESH_BUFFER_MS > Date.now()) {
    return cachedToken.accessToken;
  }

  if (!inflightTokenRequest) {
    inflightTokenRequest = fetchGraphToken().finally(() => {
      inflightTokenRequest = null;
    });
  }

  return inflightTokenRequest;
}

export function clearGraphTokenCache() {
  cachedToken = null;
}
