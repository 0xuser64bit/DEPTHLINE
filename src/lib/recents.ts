/**
 * Recent preflights — a small local memory so a curator can return to the
 * assets they were screening without re-typing mints. Purely client-side and
 * best-effort: localStorage may be unavailable (private mode, SSR), and every
 * access is guarded. Nothing here is sent anywhere.
 */
export interface RecentEntry {
  mint: string;
  symbol: string | null;
  name: string | null;
  at: number;
}

const KEY = "depthline.recent.v1";
const MAX = 8;

function available(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
}

export function readRecents(): RecentEntry[] {
  if (!available()) return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is RecentEntry => e && typeof e.mint === "string" && typeof e.at === "number")
      .slice(0, MAX);
  } catch {
    return [];
  }
}

/* ---- useSyncExternalStore bridge (cached snapshot for referential stability) */
const EMPTY: RecentEntry[] = [];
let cacheRaw: string | null = null;
let cache: RecentEntry[] = EMPTY;
const listeners = new Set<() => void>();

export function subscribeRecents(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Server snapshot — always empty so SSR and first paint agree. */
export function recentsServerSnapshot(): RecentEntry[] {
  return EMPTY;
}

export function recentsSnapshot(): RecentEntry[] {
  if (!available()) return EMPTY;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  cache = readRecents();
  return cache;
}

function notify(): void {
  for (const fn of listeners) fn();
}

export function rememberRecent(entry: { mint: string; symbol?: string | null; name?: string | null }): void {
  if (!available()) return;
  try {
    const rest = readRecents().filter((e) => e.mint !== entry.mint);
    const next: RecentEntry[] = [
      { mint: entry.mint, symbol: entry.symbol ?? null, name: entry.name ?? null, at: Date.now() },
      ...rest,
    ].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(next));
    notify();
  } catch {
    /* best-effort */
  }
}

export function forgetRecent(mint: string): void {
  if (!available()) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(readRecents().filter((e) => e.mint !== mint)));
    notify();
  } catch {
    /* best-effort */
  }
}
