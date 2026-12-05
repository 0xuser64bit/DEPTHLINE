/**
 * Stateless provider pacing: enforces a minimum spacing between call STARTS
 * for a shared upstream budget (Jupiter 1 rps, public RPC bursts).
 *
 * Workers-safe: no promise chains are shared across request contexts — each
 * caller awaits only its own sleep. Under concurrency the token bucket in
 * rate.ts remains the hard upstream guard; this gate adds per-call spacing.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Gate {
  private lastStart = 0;

  constructor(private readonly minSpacingMs: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const since = now - this.lastStart;
    if (this.lastStart > 0 && since < this.minSpacingMs) {
      await sleep(this.minSpacingMs - since + Math.random() * 80);
      this.lastStart = Date.now();
    } else {
      this.lastStart = now;
    }
    return fn();
  }
}

/** Delay honoring Retry-After / x-ratelimit-reset with exponential fallback. */
export function backoffDelay(attempt: number, hintMs?: number): number {
  if (hintMs && hintMs > 0) return hintMs + Math.random() * 500;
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
