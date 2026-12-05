/**
 * Serialized provider gate: one call in flight at a time per gate key, with a
 * minimum spacing between call starts. Used for Jupiter (1 rps free tier) and
 * public Solana RPC (per-method burst limits). Guarantees no burst even under
 * concurrent route-handler traffic.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Gate {
  private chain: Promise<unknown> = Promise.resolve();
  private lastStart = 0;

  constructor(private readonly minSpacingMs: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const task = this.chain.then(async () => {
      const since = Date.now() - this.lastStart;
      if (this.lastStart > 0 && since < this.minSpacingMs) {
        await sleep(this.minSpacingMs - since + Math.random() * 120);
      }
      this.lastStart = Date.now();
      return fn();
    });
    // isolate failures: the next task still runs
    this.chain = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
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
