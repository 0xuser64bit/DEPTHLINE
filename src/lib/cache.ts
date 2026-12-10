/**
 * In-memory TTL cache keyed by operation + params. An optimization only —
 * correctness never depends on cache hits.
 *
 * Workers-safe: resolved values are plain data and safe to share across
 * requests. We deliberately do NOT share in-flight PROMISES across requests —
 * workerd forbids resolving a promise created in another request context.
 * Concurrent misses fetch independently; the rate limiter still protects
 * upstreams from burst duplication.
 *
 * Stale-if-error: a caller may ask for an expired value to be kept a while
 * longer and returned when the refetch fails (an upstream outage or rate
 * limit). It comes back with its original retrieval time, so the provenance
 * the reader sees says how old it is.
 */

type Entry<V> = { value: V; expiresAt: number; retrievedAt: number; keepUntil: number };

const store = new Map<string, Entry<unknown>>();

export function cacheGet<V>(key: string): V | undefined {
  return cacheGetWithMeta<V>(key)?.value;
}

/** Like cacheGet, but also returns when the value was originally retrieved. */
export function cacheGetWithMeta<V>(key: string): { value: V; retrievedAt: number } | undefined {
  const hit = store.get(key);
  if (!hit) return undefined;
  const now = Date.now();
  if (hit.expiresAt <= now) {
    if (hit.keepUntil <= now) store.delete(key);
    return undefined;
  }
  return { value: hit.value as V, retrievedAt: hit.retrievedAt };
}

/** An expired value still inside its stale-if-error grace, if any. */
function cacheGetStale<V>(key: string): { value: V; retrievedAt: number } | undefined {
  const hit = store.get(key);
  if (!hit || hit.keepUntil <= Date.now()) return undefined;
  return { value: hit.value as V, retrievedAt: hit.retrievedAt };
}

const MAX_ENTRIES = 2048;

export function cacheSet<V>(key: string, value: V, ttlMs: number, staleMs = 0): number {
  if (store.size > MAX_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of store) if (v.keepUntil <= now) store.delete(k);
    // Still full: evict oldest-first (Map insertion order) instead of
    // clear-all, which nuked every warm entry and refetched the world.
    // Evict to one below the cap so the following insert lands exactly on it.
    while (store.size >= MAX_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest === undefined) break;
      store.delete(oldest);
    }
  }
  const retrievedAt = Date.now();
  // Re-inserting moves the key to the end, so eviction order stays oldest-first.
  store.delete(key);
  store.set(key, { value, expiresAt: retrievedAt + ttlMs, retrievedAt, keepUntil: retrievedAt + ttlMs + staleMs });
  return retrievedAt;
}

/** Get-through wrapper: TTL value cache, no cross-request promise sharing. */
export async function cached<V>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<V>,
): Promise<V> {
  return (await cachedWithMeta(key, ttlMs, fetcher)).value;
}

/**
 * Get-through wrapper that also reports when the value was retrieved, so
 * provenance timestamps reflect the fetch — not the later cache hit.
 * `staleIfErrorMs` keeps an expired value that long past its TTL and
 * serves it (flagged `stale`) when the refetch throws.
 */
export async function cachedWithMeta<V>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<V>,
  opts: { staleIfErrorMs?: number } = {},
): Promise<{ value: V; retrievedAt: number; stale?: true }> {
  const hit = cacheGetWithMeta<V>(key);
  if (hit !== undefined) return hit;
  try {
    const value = await fetcher();
    const retrievedAt = cacheSet(key, value, ttlMs, opts.staleIfErrorMs);
    return { value, retrievedAt };
  } catch (err) {
    const stale = opts.staleIfErrorMs ? cacheGetStale<V>(key) : undefined;
    if (stale) return { ...stale, stale: true };
    throw err;
  }
}

export function cacheStats() {
  return { entries: store.size };
}
