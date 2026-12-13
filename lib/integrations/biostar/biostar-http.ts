import { Agent, fetch as undiciFetch, type Dispatcher } from "undici";

import { isBioStarTlsInsecure } from "./biostar-config";

export type BioStarFetch = (
  input: string | URL,
  init?: RequestInit & { dispatcher?: Dispatcher },
) => Promise<Response>;

let insecureAgent: Agent | null = null;

/**
 * Returns a fetch implementation for BioStar.
 * When BIOSTAR_TLS_INSECURE=true, uses a scoped undici Agent with
 * rejectUnauthorized=false for that request only — never mutates
 * NODE_TLS_REJECT_UNAUTHORIZED or process-wide TLS defaults.
 * When false/unset, uses global fetch with normal certificate validation.
 */
export function createBioStarFetch(): BioStarFetch {
  if (!isBioStarTlsInsecure()) {
    return (input, init) => {
      const { dispatcher: _ignored, ...rest } = init ?? {};
      return fetch(input, rest);
    };
  }

  if (!insecureAgent) {
    insecureAgent = new Agent({
      connect: {
        rejectUnauthorized: false,
      },
    });
  }

  const agent = insecureAgent;
  return async (input, init) => {
    const response = await undiciFetch(input, {
      ...(init as object),
      dispatcher: agent,
    });
    // undici Response is compatible enough for header/json/text usage.
    return response as unknown as Response;
  };
}

/** Test helper — clears cached insecure agent between cases. */
export function resetBioStarHttpAgents() {
  insecureAgent = null;
}

export function isUsingInsecureBioStarTls(): boolean {
  return isBioStarTlsInsecure();
}
