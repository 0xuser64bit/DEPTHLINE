import { isValidSolanaAddress } from "@/lib/addr";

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
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap(toEntry).slice(0, MAX);
  } catch {
    return [];
  }
}

/**
 * Storage is outside the app's control (another version, an extension, a
 * hand edit): an entry is rendered and linked only once every field has the
 * shape the page expects, so a damaged one is dropped rather than crashing
 * the landing or linking somewhere other than a preflight.
 */
function toEntry(e: unknown): RecentEntry[] {
  if (!e || typeof e !== "object") return [];
  const { mint, symbol, name, at } = e as Record<string, unknown>;
  if (typeof mint !== "string" || !isValidSolanaAddress(mint)) return [];
  if (typeof at !== "number" || !Number.isFinite(at)) return [];
  return [{ mint, symbol: text(symbol), name: text(name), at }];
}

/** A label worth showing, or null (an empty symbol falls back to the address). */
function text(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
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


