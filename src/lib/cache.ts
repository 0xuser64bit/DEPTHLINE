/**
 * In-memory TTL cache keyed by operation + params. An optimization only —
 * correctness never depends on cache hits.
 *
 * Workers-safe: resolved values are plain data and safe to share across
 * requests. We deliberately do NOT share in-flight PROMISES across requests —
 * workerd forbids resolving a promise created in another request context.
 * Concurrent misses fetch independently; the rate limiter still protects
 * upstreams from burst duplication.
 */

type Entry<V> = { value: V; expiresAt: number };

const store = new Map<string, Entry<unknown>>();

export function cacheGet<V>(key: string): V | undefined {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return hit.value as V;
}

const MAX_ENTRIES = 2048;

export function cacheSet<V>(key: string, value: V, ttlMs: number): void {
  if (store.size > MAX_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k);
    // Still full: evict oldest-first (Map insertion order) instead of
    // clear-all, which nuked every warm entry and refetched the world.
    while (store.size > MAX_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest === undefined) break;
      store.delete(oldest);
    }
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/** Get-through wrapper: TTL value cache, no cross-request promise sharing. */
export async function cached<V>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<V>,
): Promise<V> {
  const hit = cacheGet<V>(key);
  if (hit !== undefined) return hit;
  const value = await fetcher();
  cacheSet(key, value, ttlMs);
  return value;
}

export function cacheStats() {
  return { entries: store.size };
}
