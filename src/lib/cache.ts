/**
 * In-memory TTL cache keyed by operation + params. An optimization only —
 * correctness never depends on cache hits. Single-flight dedupe prevents
 * thundering herds on cold keys (important under strict upstream quotas).
 */

type Entry<V> = { value: V; expiresAt: number };

const store = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export function cacheGet<V>(key: string): V | undefined {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return hit.value as V;
}

export function cacheSet<V>(key: string, value: V, ttlMs: number): void {
  if (store.size > 2048) {
    const now = Date.now();
    for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k);
    if (store.size > 2048) store.clear();
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/** Get-through wrapper with single-flight: concurrent callers share one fetch. */
export async function cached<V>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<V>,
): Promise<V> {
  const hit = cacheGet<V>(key);
  if (hit !== undefined) return hit;

  const existing = inflight.get(key);
  if (existing) return existing as Promise<V>;

  const promise = fetcher()
    .then((value) => {
      cacheSet(key, value, ttlMs);
      return value;
    })
    .finally(() => inflight.delete(key));

  inflight.set(key, promise);
  return promise;
}

export function cacheStats() {
  return { entries: store.size, inflight: inflight.size };
}
