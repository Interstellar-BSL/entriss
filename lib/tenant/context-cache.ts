/**
 * Short-lived in-process caches for tenant resolution.
 * Cuts repeated Neon round-trips from session + API auth on the same instance.
 */

type CacheEntry<T> = { value: T; expiresAt: number };

const DEFAULT_TTL_MS = 30_000;

function readCache<T>(store: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const hit = store.get(key);
  if (!hit) {
    return undefined;
  }
  if (hit.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return hit.value;
}

function writeCache<T>(
  store: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
) {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
  if (store.size > 500) {
    const now = Date.now();
    for (const [entryKey, entry] of store) {
      if (entry.expiresAt <= now) {
        store.delete(entryKey);
      }
    }
  }
}

const organizationContextStore = new Map<string, CacheEntry<unknown>>();
const tenantValidationStore = new Map<string, CacheEntry<boolean>>();

export function getCachedOrganizationContext<T>(key: string): T | undefined {
  return readCache(organizationContextStore as Map<string, CacheEntry<T>>, key);
}

export function setCachedOrganizationContext<T>(
  key: string,
  value: T,
  ttlMs = DEFAULT_TTL_MS,
) {
  writeCache(organizationContextStore as Map<string, CacheEntry<T>>, key, value, ttlMs);
}

export function invalidateOrganizationContextCache(userId?: string) {
  if (!userId) {
    organizationContextStore.clear();
    return;
  }
  for (const key of organizationContextStore.keys()) {
    if (key.startsWith(`${userId}:`)) {
      organizationContextStore.delete(key);
    }
  }
}

export function getCachedTenantValidation(key: string): boolean | undefined {
  return readCache(tenantValidationStore, key);
}

export function setCachedTenantValidation(
  key: string,
  value: boolean,
  ttlMs = DEFAULT_TTL_MS,
) {
  writeCache(tenantValidationStore, key, value, ttlMs);
}

export function organizationContextCacheKey(
  userId: string,
  systemRole: string | null | undefined,
) {
  return `${userId}:${systemRole ?? "none"}`;
}

export function tenantValidationCacheKey(userId: string, organizationId: string) {
  return `${userId}:${organizationId}`;
}
