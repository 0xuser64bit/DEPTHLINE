import { describe, expect, it, vi } from "vitest";
import { acquire, acquireLadderSlot, acquireWait, ladderInUse, checkInbound, RateLimitError, WindowLimiter } from "./rate";

describe("ladder slots", () => {
  it("enforces the per-IP concurrency limit", () => {
    const a = acquireLadderSlot("slot-test-1");
    const b = acquireLadderSlot("slot-test-1");
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(acquireLadderSlot("slot-test-1")).toBeNull();
    expect(ladderInUse("slot-test-1")).toBe(2);
    a!.release();
    b!.release();
  });

  it("release is idempotent and frees exactly one slot", () => {
    const a = acquireLadderSlot("slot-test-2")!;
    const b = acquireLadderSlot("slot-test-2")!;
    a.release();
    a.release();
    expect(ladderInUse("slot-test-2")).toBe(1);
    const c = acquireLadderSlot("slot-test-2");
    expect(c).not.toBeNull();
    expect(acquireLadderSlot("slot-test-2")).toBeNull();
    b.release();
    c!.release();
    expect(ladderInUse("slot-test-2")).toBe(0);
  });

  it("slots are independent per IP", () => {
    const a = acquireLadderSlot("slot-test-3a")!;
    const b = acquireLadderSlot("slot-test-3a")!;
    expect(acquireLadderSlot("slot-test-3b")).not.toBeNull();
    a.release();
    b.release();
  });
});

describe("inbound limiter", () => {
  it("rejects after the burst capacity drains", () => {
    const ip = "inbound-burst-test";
    for (let i = 0; i < 45; i++) expect(checkInbound(ip).ok).toBe(true);
    const blocked = checkInbound(ip);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterS).toBeGreaterThanOrEqual(1);
  });
});

describe("outbound budget", () => {
  it("acquireWait waits for a refill instead of failing the request", async () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < 4; i++) acquire("solana"); // drain burst capacity
      const pending = acquireWait("solana");
      await vi.advanceTimersByTimeAsync(1500); // ~0.8 tokens/s
      await expect(pending).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("WindowLimiter", () => {
  it("lets a burst inside the budget go out at once", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      const w = new WindowLimiter("t", 3, 60_000);
      const t0 = Date.now();
      await Promise.all([w.acquire(0), w.acquire(0), w.acquire(0)]);
      expect(Date.now() - t0).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a start further away than the caller can wait, with the time to retry", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      const w = new WindowLimiter("t", 2, 60_000);
      await w.acquire(0);
      vi.setSystemTime(1_010_000);
      await w.acquire(0);
      const err = await w.acquire(5_000).catch((e) => e);
      expect(err).toBeInstanceOf(RateLimitError);
      // the first start leaves the window 50s from now
      expect(err.retryAfterMs).toBe(50_000);
      expect(w.retryAfterMs()).toBe(50_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for a slot within reach, then never exceeds the window", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      const w = new WindowLimiter("t", 2, 10_000);
      const starts: number[] = [];
      const go = () => w.acquire(30_000).then(() => starts.push(Date.now() - 1_000_000));
      const all = Promise.all([go(), go(), go(), go(), go()]);
      await vi.advanceTimersByTimeAsync(30_000);
      await all;
      expect(starts).toEqual([0, 0, 10_000, 10_000, 20_000]);
      // any 10s window holds at most two starts
      for (const s of starts) expect(starts.filter((t) => t > s - 10_000 && t <= s).length).toBeLessThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a cooldown holds new starts and refuses callers that were already waiting", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      const w = new WindowLimiter("t", 1, 10_000);
      await w.acquire(0);
      const waiting = w.acquire(20_000).catch((e) => e);
      w.cooldown(30_000);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await waiting).toBeInstanceOf(RateLimitError);
      expect(w.retryAfterMs()).toBe(20_000);
      await expect(w.acquire(1_000)).rejects.toBeInstanceOf(RateLimitError);
    } finally {
      vi.useRealTimers();
    }
  });
});
