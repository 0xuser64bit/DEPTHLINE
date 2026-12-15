/**
 * Outbound rate limiting + inbound IP limiting.
 *
 * Outbound: per-provider token buckets sized to our documented upstream quotas
 * (docs/API_DESIGN.md) plus pacing floors — Jupiter's 1 rps free tier is the
 * binding constraint, enforced both by bucket and minimum spacing.
 *
 * Inbound: simple per-IP token buckets protecting the same upstream budgets.
 */

type Bucket = { tokens: number; last: number; capacity: number; refillPerSec: number };

const buckets = new Map<string, Bucket>();

export type ProviderBudget = "coingecko" | "coingecko-demo" | "jupiter" | "solana" | "helius";

const BUDGETS: Record<ProviderBudget, { capacity: number; refillPerSec: number }> = {
  coingecko: { capacity: 60, refillPerSec: 4 }, // Analyst: 500 rpm → conservative 4 rps
  "coingecko-demo": { capacity: 24, refillPerSec: 0.4 }, // Demo: 30 rpm → 24/min steady, burst 24
  jupiter: { capacity: 2, refillPerSec: 0.9 }, // free key 1 rps (0.5 keyless below)
  solana: { capacity: 4, refillPerSec: 0.8 }, // public RPC per-method bursts
  helius: { capacity: 8, refillPerSec: 8 }, // 10 rpc rps free
};

/** Keyless Jupiter runs at half the rate of keyed access. */
export function jupiterBudget(apiKey: boolean): { capacity: number; refillPerSec: number } {
  return apiKey ? BUDGETS.jupiter : { capacity: 1, refillPerSec: 0.45 };
}

export class RateLimitError extends Error {
  readonly retryAfterMs: number;
  constructor(budget: string, retryAfterMs: number) {
    super(`rate budget exhausted: ${budget}`);
    this.name = "RateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

function take(name: string, cfg: { capacity: number; refillPerSec: number }, cost: number) {
  const now = Date.now();
  let b = buckets.get(name);
  if (!b) {
    b = { tokens: cfg.capacity, last: now, capacity: cfg.capacity, refillPerSec: cfg.refillPerSec };
    buckets.set(name, b);
  }
  const elapsed = (now - b.last) / 1000;
  b.tokens = Math.min(b.capacity, b.tokens + elapsed * b.refillPerSec);
  b.last = now;
  if (b.tokens < cost) {
    const waitMs = Math.ceil(((cost - b.tokens) / b.refillPerSec) * 1000);
    throw new RateLimitError(name, waitMs);
  }
  b.tokens -= cost;
}

/** Acquire one token; throws RateLimitError if the budget would go negative. */
export function acquire(budget: ProviderBudget, cost = 1, opts?: { apiKey?: boolean }) {
  if (budget === "jupiter") {
    take("jupiter", jupiterBudget(opts?.apiKey ?? false), cost);
  } else {
    take(budget, BUDGETS[budget], cost);
  }
}

/**
 * Acquire, waiting for the bucket to refill instead of failing the request.
 * Callers are already paced by their provider Gate, so a local-bucket miss
 * should slow a call down, not turn a page load into a 502.
 */
export async function acquireWait(budget: ProviderBudget, cost = 1, opts?: { apiKey?: boolean }): Promise<void> {
  for (;;) {
    try {
      acquire(budget, cost, opts);
      return;
    } catch (err) {
      if (!(err instanceof RateLimitError)) throw err;
      await new Promise((r) => setTimeout(r, Math.min(err.retryAfterMs + 25, 10_000)));
    }
  }
}

// ---- per-minute upstream windows -------------------------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sliding-window budget for an upstream that publishes "N calls a minute"
 * (the keyless GeckoTerminal mirror: 10). A burst inside the budget goes
 * out at once, so a page's three independent reads take one round trip
 * rather than three paced slots; past it, each caller books the earliest
 * start that keeps at most `limit` starts in any `windowMs`.
 *
 * Booking is synchronous and holds plain numbers (no promise is shared
 * across requests, which workerd forbids). A caller whose slot is further
 * away than it can wait is refused with the time to retry, so a page load
 * never queues for most of a minute behind other people's reads.
 */
export class WindowLimiter {
  private starts: number[] = [];
  private blockedUntil = 0;

  constructor(
    readonly name: string,
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** When the next start could go, given the starts already booked (FIFO). */
  private nextSlot(now: number): number {
    this.starts = this.starts.filter((t) => t > now - this.windowMs);
    const n = this.starts.length;
    const windowFree = n < this.limit ? now : this.starts[n - this.limit] + this.windowMs;
    return Math.max(now, windowFree, this.blockedUntil, n ? this.starts[n - 1] : 0);
  }

  /** ms until a start could go (0: now). */
  retryAfterMs(): number {
    const now = Date.now();
    return this.nextSlot(now) - now;
  }

  /**
   * Book a start and wait for it. Throws RateLimitError (with the wait)
   * when the slot is more than `maxWaitMs` away, or when the upstream
   * refused another call while this one waited.
   */
  async acquire(maxWaitMs: number): Promise<void> {
    const now = Date.now();
    const at = this.nextSlot(now);
    if (at - now > maxWaitMs) throw new RateLimitError(this.name, at - now);
    this.starts.push(at);
    if (at > now) await sleep(at - now);
    const blocked = this.blockedUntil - Date.now();
    if (blocked > 0) throw new RateLimitError(this.name, blocked);
  }

  /** The upstream answered 429: hold every start until it has had time to recover. */
  cooldown(ms: number): void {
    this.blockedUntil = Math.max(this.blockedUntil, Date.now() + ms);
  }
}

// ---- inbound -------------------------------------------------------------

type IpBucket = { tokens: number; last: number };
const inbound = new Map<string, IpBucket>();
const INBOUND = { capacity: 45, refillPerSec: 0.9 }; // ~54 rpm steady, burst 45

/** Drop buckets that have fully refilled — bounds the per-IP map when
 *  clients rotate addresses (x-forwarded-for is client-controlled off-CF). */
function sweepInbound(now: number) {
  for (const [ip, b] of inbound) {
    const refilled = Math.min(
      INBOUND.capacity,
      b.tokens + ((now - b.last) / 1000) * INBOUND.refillPerSec,
    );
    if (refilled >= INBOUND.capacity) inbound.delete(ip);
  }
}

export function checkInbound(ip: string): { ok: boolean; retryAfterS: number } {
  const now = Date.now();
  if (inbound.size > 4096) sweepInbound(now);
  let b = inbound.get(ip);
  if (!b) {
    b = { tokens: INBOUND.capacity, last: now };
    inbound.set(ip, b);
  }
  b.tokens = Math.min(INBOUND.capacity, b.tokens + ((now - b.last) / 1000) * INBOUND.refillPerSec);
  b.last = now;
  if (b.tokens < 1) {
    return { ok: false, retryAfterS: Math.ceil((1 - b.tokens) / INBOUND.refillPerSec) };
  }
  b.tokens -= 1;
  return { ok: true, retryAfterS: 0 };
}

const inflightLadders = new Map<string, number>();
export const LADDER_MAX_CONCURRENT = 2;

export interface LadderSlot {
  /** Idempotent: safe to call from both stream-cancel and stream-finally. */
  release: () => void;
}

/**
 * Acquire one of `max` concurrent ladder slots for an IP, or null when the
 * limit is reached. (The previous implementation returned a snapshot
 * object whose mutation never reached the map, so the limit was never
 * enforced — and early error returns leaked slots permanently.)
 */
export function acquireLadderSlot(ip: string, max = LADDER_MAX_CONCURRENT): LadderSlot | null {
  const used = inflightLadders.get(ip) ?? 0;
  if (used >= max) return null;
  inflightLadders.set(ip, used + 1);
  let released = false;
  return {
    release() {
      if (released) return;
      released = true;
      const cur = inflightLadders.get(ip) ?? 0;
      if (cur <= 1) inflightLadders.delete(ip);
      else inflightLadders.set(ip, cur - 1);
    },
  };
}

export function ladderInUse(ip: string): number {
  return inflightLadders.get(ip) ?? 0;
}
