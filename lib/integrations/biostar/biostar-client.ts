import {
  getBioStarApiPrefix,
  getBioStarBaseUrl,
  getBioStarLoginId,
  getBioStarPassword,
  getBioStarRequestTimeoutMs,
  getBioStarUserGroupId,
  isBioStarLiveEnabled,
} from "./biostar-config";
import type {
  BioStarCard,
  BioStarCardAssignment,
  BioStarCreateUserInput,
  BioStarDevice,
  BioStarFingerprintScan,
  BioStarSession,
  BioStarUpdateUserInput,
  BioStarUser,
} from "./biostar-dto";
import { BioStarApiError, isSessionExpiredError } from "./biostar-errors";
import { createBioStarFetch, type BioStarFetch } from "./biostar-http";
import { mapAccessCardNumberForBioStar } from "./biostar-mapper";
import {
  isBioStarSuccessCode,
  parseBioStarCard,
  parseBioStarCardCollection,
  parseBioStarDeviceCollection,
  parseBioStarUser,
  parseBioStarUserCollection,
  parseCreatedUserId,
  parseFingerprintScanTemplate0,
  readBioStarResponseCode,
} from "./biostar-validate";

const MAX_ATTEMPTS = 3;
const SESSION_HEADER = "bs-session-id";

export type BioStarApiClient = {
  authenticate(): Promise<BioStarSession>;
  healthCheck(): Promise<{ ok: boolean; message: string }>;
  listUsers(options?: {
    limit?: number;
    offset?: number;
    groupId?: number;
  }): Promise<BioStarUser[]>;
  getUser(userId: string): Promise<BioStarUser | null>;
  findUserByLoginId(loginId: string): Promise<BioStarUser | null>;
  createUser(input: BioStarCreateUserInput): Promise<BioStarUser>;
  updateUser(userId: string, patch: BioStarUpdateUserInput): Promise<BioStarUser>;
  listCards(options?: { limit?: number; offset?: number }): Promise<BioStarCard[]>;
  findCardByCardId(cardId: string): Promise<BioStarCard | null>;
  createCsnCard(assignment: BioStarCardAssignment): Promise<BioStarCard>;
  listDevices(options?: { limit?: number; offset?: number }): Promise<BioStarDevice[]>;
  scanFingerprint(
    deviceId: string,
    options?: { enrollQuality?: number },
  ): Promise<BioStarFingerprintScan>;
  identifyFinger(template0Base64: string): Promise<{
    duplicate: boolean;
    matchedUserId: string | null;
  }>;
  verifyFingerprintPair(
    deviceId: string,
    template0Base64: string,
    template1Base64: string,
  ): Promise<boolean>;
  updateFingerprintTemplates(
    userId: string,
    templates: { template0Base64: string; template1Base64: string },
  ): Promise<BioStarUser>;
  clearFingerprintTemplates(userId: string): Promise<BioStarUser>;
};

type ClientDeps = {
  fetchImpl?: BioStarFetch;
  wait?: (ms: number) => Promise<void>;
};

let cachedSession: BioStarSession | null = null;
let loginInFlight: Promise<BioStarSession> | null = null;

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function retryDelay(attempt: number, response?: Response) {
  const header = response?.headers.get("retry-after");
  const seconds = header ? Number(header) : Number.NaN;
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 10_000);
  }
  return Math.min(250 * 2 ** (attempt - 1), 4_000);
}

function apiUrl(path: string): URL {
  const base = getBioStarBaseUrl();
  if (!base) {
    throw new BioStarApiError(
      "BIOSTAR_BASE_URL is not configured",
      null,
      false,
      "NOT_CONFIGURED",
    );
  }
  const prefix = getBioStarApiPrefix();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const fullPath = normalized.startsWith(prefix)
    ? normalized
    : `${prefix}${normalized}`;
  return new URL(fullPath.replace(/^\//, ""), `${base}/`);
}

function resolveFetch(): BioStarFetch {
  return createBioStarFetch();
}

function readSessionHeader(response: Response): string | null {
  const direct =
    response.headers.get(SESSION_HEADER) ??
    response.headers.get("bs_session_id") ??
    response.headers.get("session-id");
  if (direct?.trim()) {
    return direct.trim();
  }
  const setCookie = response.headers.get("set-cookie");
  if (!setCookie) {
    return null;
  }
  const match = setCookie.match(/bs-session-id=([^;]+)/i);
  return match?.[1]?.trim() ?? null;
}

async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new BioStarApiError(
      "BioStar returned a non-JSON response",
      response.status,
      false,
      "INVALID_JSON",
    );
  }
}

function assertLiveMode() {
  if (!isBioStarLiveEnabled()) {
    throw new BioStarApiError(
      "BioStar live mode is not enabled or credentials are incomplete",
      null,
      false,
      "NOT_CONFIGURED",
    );
  }
}

export function clearBioStarSessionCache() {
  cachedSession = null;
  loginInFlight = null;
}

async function login(
  fetchImpl: BioStarFetch,
  wait: (ms: number) => Promise<void>,
): Promise<BioStarSession> {
  const loginId = getBioStarLoginId();
  const password = getBioStarPassword();
  if (!loginId || !password) {
    throw new BioStarApiError(
      "BioStar login credentials are not configured",
      null,
      false,
      "NOT_CONFIGURED",
    );
  }

  const url = apiUrl("/login");
  const timeoutMs = getBioStarRequestTimeoutMs();

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          User: {
            login_id: loginId,
            password,
          },
        }),
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (attempt === MAX_ATTEMPTS) {
        const aborted =
          error instanceof Error && error.name === "AbortError";
        throw new BioStarApiError(
          aborted
            ? "BioStar login timed out"
            : "BioStar login failed before a response was received",
          null,
          true,
          aborted ? "TIMEOUT" : "NETWORK",
        );
      }
      await wait(retryDelay(attempt));
      continue;
    }
    clearTimeout(timer);

    const body = await readJsonBody(response);
    const biostarCode = readBioStarResponseCode(body);
    const sessionId = readSessionHeader(response);

    if (response.ok && sessionId && isBioStarSuccessCode(biostarCode)) {
      const session: BioStarSession = {
        sessionId,
        obtainedAt: Date.now(),
      };
      cachedSession = session;
      return session;
    }

    if (response.status === 401 || response.status === 403 || biostarCode === "101") {
      throw new BioStarApiError(
        "BioStar authentication failed",
        response.status,
        false,
        "AUTH_FAILED",
        biostarCode,
      );
    }

    if (
      attempt < MAX_ATTEMPTS &&
      (response.status === 408 ||
        response.status === 429 ||
        response.status >= 500)
    ) {
      await wait(retryDelay(attempt, response));
      continue;
    }

    throw new BioStarApiError(
      `BioStar login failed (${response.status}${biostarCode ? `, code ${biostarCode}` : ""})`,
      response.status,
      false,
      "AUTH_FAILED",
      biostarCode,
    );
  }

  throw new BioStarApiError("BioStar login failed", null, true, "AUTH_FAILED");
}

async function ensureSession(
  fetchImpl: BioStarFetch,
  wait: (ms: number) => Promise<void>,
): Promise<BioStarSession> {
  if (cachedSession?.sessionId) {
    return cachedSession;
  }
  if (!loginInFlight) {
    loginInFlight = login(fetchImpl, wait).finally(() => {
      loginInFlight = null;
    });
  }
  return loginInFlight;
}

async function requestJson(
  method: string,
  path: string,
  body: unknown | undefined,
  fetchImpl: BioStarFetch,
  wait: (ms: number) => Promise<void>,
  allowRetryLogin: boolean,
): Promise<unknown> {
  assertLiveMode();
  const session = await ensureSession(fetchImpl, wait);
  const url = apiUrl(path);
  const timeoutMs = getBioStarRequestTimeoutMs();

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          [SESSION_HEADER]: session.sessionId,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      clearTimeout(timer);
      if (attempt === MAX_ATTEMPTS) {
        const aborted =
          error instanceof Error && error.name === "AbortError";
        throw new BioStarApiError(
          aborted
            ? `BioStar ${method} ${path} timed out`
            : `BioStar ${method} ${path} failed before a response was received`,
          null,
          true,
          aborted ? "TIMEOUT" : "NETWORK",
        );
      }
      await wait(retryDelay(attempt));
      continue;
    }
    clearTimeout(timer);

    const payload = await readJsonBody(response);
    const biostarCode = readBioStarResponseCode(payload);

    if (
      allowRetryLogin &&
      (response.status === 401 ||
        biostarCode === "10" ||
        String(payload).toLowerCase().includes("login required"))
    ) {
      clearBioStarSessionCache();
      await ensureSession(fetchImpl, wait);
      return requestJson(method, path, body, fetchImpl, wait, false);
    }

    if (response.ok && isBioStarSuccessCode(biostarCode)) {
      return payload;
    }

    if (
      attempt < MAX_ATTEMPTS &&
      (response.status === 408 ||
        response.status === 429 ||
        response.status >= 500)
    ) {
      await wait(retryDelay(attempt, response));
      continue;
    }

    throw new BioStarApiError(
      `BioStar ${method} ${path} failed (${response.status}${biostarCode ? `, code ${biostarCode}` : ""})`,
      response.status,
      false,
      response.status === 404 ? "NOT_FOUND" : "API_ERROR",
      biostarCode,
    );
  }

  throw new BioStarApiError(
    `BioStar ${method} ${path} failed`,
    null,
    true,
    "API_ERROR",
  );
}

export function createBioStarClient(deps: ClientDeps = {}): BioStarApiClient {
  const wait = deps.wait ?? sleep;

  const withFetch = async <T>(run: (fetchImpl: BioStarFetch) => Promise<T>) => {
    const fetchImpl = deps.fetchImpl ?? resolveFetch();
    return run(fetchImpl);
  };

  return {
    async authenticate() {
      assertLiveMode();
      clearBioStarSessionCache();
      return withFetch((fetchImpl) => login(fetchImpl, wait));
    },

    async healthCheck() {
      try {
        assertLiveMode();
        await withFetch(async (fetchImpl) => {
          await ensureSession(fetchImpl, wait);
          // Lightweight authenticated call — list one user from default group.
          await requestJson(
            "GET",
            `/users?limit=1&offset=0&group_id=${getBioStarUserGroupId()}`,
            undefined,
            fetchImpl,
            wait,
            true,
          );
        });
        return { ok: true, message: "BioStar authentication and user list succeeded" };
      } catch (error) {
        if (isSessionExpiredError(error)) {
          return { ok: false, message: "BioStar session expired" };
        }
        if (error instanceof BioStarApiError) {
          return { ok: false, message: error.message };
        }
        return {
          ok: false,
          message:
            error instanceof Error ? error.message : "BioStar health check failed",
        };
      }
    },

    async listUsers(options) {
      const limit = options?.limit ?? 50;
      const offset = options?.offset ?? 0;
      const groupId = options?.groupId ?? getBioStarUserGroupId();
      return withFetch(async (fetchImpl) => {
        const payload = await requestJson(
          "GET",
          `/users?limit=${limit}&offset=${offset}&group_id=${groupId}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        return parseBioStarUserCollection(payload);
      });
    },

    async getUser(userId) {
      return withFetch(async (fetchImpl) => {
        try {
          const payload = await requestJson(
            "GET",
            `/users/${encodeURIComponent(userId)}`,
            undefined,
            fetchImpl,
            wait,
            true,
          );
          return parseBioStarUser(payload);
        } catch (error) {
          if (error instanceof BioStarApiError && error.code === "NOT_FOUND") {
            return null;
          }
          if (
            error instanceof BioStarApiError &&
            (error.status === 400 || error.status === 404)
          ) {
            return null;
          }
          throw error;
        }
      });
    },

    async findUserByLoginId(loginId) {
      return withFetch(async (fetchImpl) => {
        const payload = await requestJson(
          "POST",
          "/v2/users/search",
          {
            limit: 20,
            search_text: loginId,
          },
          fetchImpl,
          wait,
          true,
        );
        const users = parseBioStarUserCollection(payload);
        const exact = users.find(
          (user) => user.loginId?.toLowerCase() === loginId.toLowerCase(),
        );
        return exact ?? null;
      });
    },

    async createUser(input) {
      return withFetch(async (fetchImpl) => {
        const payload = await requestJson(
          "POST",
          "/users",
          {
            User: {
              name: input.name,
              user_id: input.userId,
              login_id: input.loginId,
              disabled: input.disabled ?? false,
              start_datetime: input.startDatetime,
              expiry_datetime: input.expiryDatetime,
              user_group_id: { id: input.userGroupId },
            },
          },
          fetchImpl,
          wait,
          true,
        );
        const createdId = parseCreatedUserId(payload) ?? input.userId;
        const loaded = await requestJson(
          "GET",
          `/users/${encodeURIComponent(createdId)}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        const user = parseBioStarUser(loaded);
        if (!user) {
          return {
            userId: createdId,
            name: input.name,
            loginId: input.loginId,
            disabled: input.disabled ?? false,
            startDatetime: input.startDatetime,
            expiryDatetime: input.expiryDatetime,
            cards: [],
            fingerprintTemplateCount: 0,
          };
        }
        return user;
      });
    },

    async updateUser(userId, patch) {
      return withFetch(async (fetchImpl) => {
        const User: Record<string, unknown> = {};
        if (patch.name !== undefined) {
          User.name = patch.name;
        }
        if (patch.startDatetime !== undefined) {
          User.start_datetime = patch.startDatetime;
        }
        if (patch.expiryDatetime !== undefined) {
          User.expiry_datetime = patch.expiryDatetime;
        }
        if (patch.disabled !== undefined) {
          User.disabled = patch.disabled;
        }
        if (patch.userGroupId !== undefined) {
          User.user_group_id = { id: patch.userGroupId };
        }
        if (patch.cardIds !== undefined) {
          // Empty array clears assigned credentials (checkout revoke).
          // BioStar expects enrolled card DB ids: [{ id: "<cardDbId>" }].
          User.cards = (patch.cardIds ?? []).map((id) => ({ id }));
        }
        await requestJson(
          "PUT",
          `/users/${encodeURIComponent(userId)}`,
          { User },
          fetchImpl,
          wait,
          true,
        );
        const loaded = await requestJson(
          "GET",
          `/users/${encodeURIComponent(userId)}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        const user = parseBioStarUser(loaded);
        if (!user) {
          throw new BioStarApiError(
            "BioStar user update succeeded but user could not be reloaded",
            null,
            false,
            "INVALID_JSON",
          );
        }
        return user;
      });
    },

    async listCards(options) {
      const limit = options?.limit ?? 100;
      const offset = options?.offset ?? 0;
      return withFetch(async (fetchImpl) => {
        const payload = await requestJson(
          "GET",
          `/cards?limit=${limit}&offset=${offset}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        return parseBioStarCardCollection(payload);
      });
    },

    async findCardByCardId(cardId) {
      const normalized = mapAccessCardNumberForBioStar(cardId).cardId;
      const cards = await this.listCards({ limit: 200, offset: 0 });
      return (
        cards.find(
          (card) =>
            card.cardId === normalized ||
            card.displayCardId === cardId.trim() ||
            card.cardId === cardId.trim(),
        ) ?? null
      );
    },

    async createCsnCard(assignment) {
      return withFetch(async (fetchImpl) => {
        const mapped = mapAccessCardNumberForBioStar(assignment.cardNumber);
        const cardTypeId = assignment.cardTypeId ?? "0";
        const payload = await requestJson(
          "POST",
          "/cards",
          {
            Card: {
              card_type: {
                id: cardTypeId,
                // Lab GET /cards/types: CSN id=0 uses type=1
                type: cardTypeId === "0" ? "1" : "1",
              },
              card_id: mapped.cardId,
              display_card_id: mapped.displayCardId,
            },
          },
          fetchImpl,
          wait,
          true,
        );
        const created = parseBioStarCard(payload);
        if (created?.id) {
          return created;
        }
        // Some builds return only Response — reload by card_id.
        const listed = await requestJson(
          "GET",
          `/cards?limit=50&offset=0`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        const match = parseBioStarCardCollection(listed).find(
          (card) =>
            card.cardId === mapped.cardId ||
            card.displayCardId === mapped.displayCardId,
        );
        if (!match?.id) {
          throw new BioStarApiError(
            "BioStar card create succeeded but card id was not returned",
            null,
            false,
            "INVALID_JSON",
          );
        }
        return match;
      });
    },

    async listDevices(options) {
      const limit = options?.limit ?? 50;
      const offset = options?.offset ?? 0;
      return withFetch(async (fetchImpl) => {
        const payload = await requestJson(
          "GET",
          `/devices?limit=${limit}&offset=${offset}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        return parseBioStarDeviceCollection(payload);
      });
    },

    async scanFingerprint(deviceId, options) {
      return withFetch(async (fetchImpl) => {
        const payload = await requestJson(
          "POST",
          `/devices/${encodeURIComponent(deviceId)}/scan_fingerprint`,
          {
            enroll_quality: options?.enrollQuality ?? 50,
            raw_image: false,
          },
          fetchImpl,
          wait,
          true,
        );
        const template0Base64 = parseFingerprintScanTemplate0(payload);
        if (!template0Base64) {
          throw new BioStarApiError(
            "BioStar fingerprint scan returned no template0",
            null,
            false,
            "INVALID_JSON",
          );
        }
        return { template0Base64, quality: null };
      });
    },

    async identifyFinger(template0Base64) {
      return withFetch(async (fetchImpl) => {
        try {
          const payload = await requestJson(
            "POST",
            "/server_matching/identify_finger",
            { template: template0Base64 },
            fetchImpl,
            wait,
            true,
          );
          const root =
            payload && typeof payload === "object"
              ? (payload as Record<string, unknown>)
              : null;
          const user =
            root && typeof root.User === "object" && root.User
              ? (root.User as Record<string, unknown>)
              : null;
          const matchedUserId =
            user && (user.user_id != null || user.userId != null)
              ? String(user.user_id ?? user.userId)
              : null;
          return { duplicate: Boolean(matchedUserId), matchedUserId };
        } catch (error) {
          // Suprema docs: HTTP 500 "Failed to identify fingerprint" means no duplicate.
          if (
            error instanceof BioStarApiError &&
            (error.status === 500 ||
              error.message.toLowerCase().includes("identify") ||
              error.biostarCode === "1209")
          ) {
            return { duplicate: false, matchedUserId: null };
          }
          throw error;
        }
      });
    },

    async verifyFingerprintPair(deviceId, template0Base64, template1Base64) {
      return withFetch(async (fetchImpl) => {
        await requestJson(
          "POST",
          `/devices/${encodeURIComponent(deviceId)}/verify_fingerprint`,
          {
            template0: template0Base64,
            template1: template1Base64,
          },
          fetchImpl,
          wait,
          true,
        );
        return true;
      });
    },

    async updateFingerprintTemplates(userId, templates) {
      return withFetch(async (fetchImpl) => {
        await requestJson(
          "PUT",
          `/users/${encodeURIComponent(userId)}`,
          {
            User: {
              fingerprint_templates: [
                {
                  template0: templates.template0Base64,
                  template1: templates.template1Base64,
                  finger_mask: false,
                  isNew: true,
                },
              ],
            },
          },
          fetchImpl,
          wait,
          true,
        );
        const loaded = await requestJson(
          "GET",
          `/users/${encodeURIComponent(userId)}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        const user = parseBioStarUser(loaded);
        if (!user) {
          throw new BioStarApiError(
            "BioStar fingerprint update succeeded but user could not be reloaded",
            null,
            false,
            "INVALID_JSON",
          );
        }
        return user;
      });
    },

    async clearFingerprintTemplates(userId) {
      return withFetch(async (fetchImpl) => {
        await requestJson(
          "PUT",
          `/users/${encodeURIComponent(userId)}`,
          {
            User: {
              fingerprint_templates: [],
            },
          },
          fetchImpl,
          wait,
          true,
        );
        const loaded = await requestJson(
          "GET",
          `/users/${encodeURIComponent(userId)}`,
          undefined,
          fetchImpl,
          wait,
          true,
        );
        const user = parseBioStarUser(loaded);
        if (!user) {
          throw new BioStarApiError(
            "BioStar fingerprint clear succeeded but user could not be reloaded",
            null,
            false,
            "INVALID_JSON",
          );
        }
        return user;
      });
    },
  };
}
