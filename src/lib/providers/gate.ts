/**
 * Stateless provider pacing: enforces a minimum spacing between call STARTS
 * for a shared upstream budget (Jupiter 1 rps, public RPC bursts).
 *
 * Reservation model: each caller synchronously books the next available
 * start slot (a plain number — no promise is ever shared across request
 * contexts, which workerd forbids), then sleeps only its own wait. Under
 * concurrency this guarantees starts are spaced by >= minSpacingMs; the
 * previous "sleep until lastStart+spacing" scheme let N concurrent callers
 * all compute the same wake-up time and burst through together.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Gate {
  private nextStart = 0;

  constructor(private readonly minSpacingMs: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const start = Math.max(now, this.nextStart);
    this.nextStart = start + this.minSpacingMs;
    const wait = start - now;
    if (wait > 0) await sleep(wait);
    return fn();
  }
}

/** Delay honoring Retry-After / x-ratelimit-reset with exponential fallback.
 *  Hints are capped: an interactive flow must never sleep on an upstream's
 *  say-so for minutes (CoinGecko can suggest 60s+ on 429). */
export function backoffDelay(attempt: number, hintMs?: number): number {
  if (hintMs && hintMs > 0) return Math.min(hintMs, 30_000) + Math.random() * 500;
  const base = 1000 * 2 ** attempt;
  return Math.min(30_000, base) + Math.random() * 300;
}

export function retryAfterHeader(headers: Headers): number | undefined {
  const ra = headers.get("retry-after");
  if (ra) {
    const sec = Number(ra);
    if (Number.isFinite(sec)) return sec * 1000;
    const d = Date.parse(ra);
    if (Number.isFinite(d)) return Math.max(0, d - Date.now());
  }
  const reset = headers.get("x-ratelimit-reset");
  if (reset) {
    const s = Number(reset);
    if (Number.isFinite(s)) return Math.max(0, s * 1000 - Date.now());
  }
  return undefined;
}
