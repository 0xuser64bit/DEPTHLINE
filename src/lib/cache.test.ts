import { describe, expect, it, vi } from "vitest";
import { cacheGet, cacheSet, cacheStats, cached, cachedWithMeta } from "./cache";

describe("cache", () => {
  it("stores and expires", async () => {
    vi.useFakeTimers();
    cacheSet("k", 1, 1000);
    expect(cacheGet("k")).toBe(1);
    vi.advanceTimersByTime(1500);
    expect(cacheGet("k")).toBeUndefined();
    vi.useRealTimers();
  });

  it("concurrent misses fetch independently (no cross-request promise sharing)", async () => {
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return "v";
    };
    const [a, b, c] = await Promise.all([
      cached("sf", 10_000, fetcher),
      cached("sf", 10_000, fetcher),
      cached("sf", 10_000, fetcher),
    ]);
    // Workers isolation contract: values are shared, promises are not.
    // The rate limiter (not the cache) protects upstreams from duplication.
    expect(calls).toBe(3);
    expect(a).toBe(b);
    expect(c).toBe("v");
  });

  it("second call within TTL hits the value cache", async () => {
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      return "v";
    };
    await cached("ttl", 10_000, fetcher);
    const second = await cached("ttl", 10_000, fetcher);
    expect(calls).toBe(1);
    expect(second).toBe("v");
  });

  it("evicts oldest-first instead of clearing everything when full", () => {
    for (let i = 0; i < 2100; i++) cacheSet(`evict-${i}`, i, 600_000);
    expect(cacheGet<number>("evict-0")).toBeUndefined();
    expect(cacheGet<number>("evict-2099")).toBe(2099);
    // newest entries survive — the cache did not wholesale clear
    expect(cacheGet<number>("evict-2000")).toBe(2000);
    expect(cacheStats().entries).toBeLessThanOrEqual(2048);
  });

  it("cachedWithMeta preserves the original retrieval time on a hit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    let calls = 0;
    const fetcher = async () => {
      calls += 1;
      return "v";
    };
    const first = await cachedWithMeta("meta", 60_000, fetcher);
    vi.setSystemTime(25_000);
    const second = await cachedWithMeta("meta", 60_000, fetcher);
    expect(calls).toBe(1);
    expect(first).toEqual({ value: "v", retrievedAt: 10_000 });
    expect(second).toEqual({ value: "v", retrievedAt: 10_000 });
    vi.useRealTimers();
  });

  it("propagates fetcher failure and does not cache it", async () => {
    await expect(cached("err", 10_000, async () => {
      throw new Error("boom");
    })).rejects.toThrow("boom");
    let ok = false;
    const result = await cached("err", 10_000, async () => {
      ok = true;
      return "ok";
    });
    expect(result).toBe("ok");
    expect(ok).toBe(true);
  });

  it("serves an expired value with its own retrieval time when the refetch fails (stale-if-error)", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(100_000);
      await cachedWithMeta("sie", 1_000, async () => "old", { staleIfErrorMs: 60_000 });
      vi.setSystemTime(110_000);
      const boom = async (): Promise<string> => {
        throw new Error("429");
      };
      expect(await cachedWithMeta("sie", 1_000, boom, { staleIfErrorMs: 60_000 })).toEqual({
        value: "old",
        retrievedAt: 100_000,
        stale: true,
      });
      // an expired value is never returned as a plain hit
      expect(cacheGet("sie")).toBeUndefined();
      // past the grace it is gone, and the failure propagates
      vi.setSystemTime(200_000);
      await expect(cachedWithMeta("sie", 1_000, boom, { staleIfErrorMs: 60_000 })).rejects.toThrow("429");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a successful refetch replaces the stale value", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(100_000);
      await cachedWithMeta("sie2", 1_000, async () => "old", { staleIfErrorMs: 60_000 });
      vi.setSystemTime(105_000);
      expect(await cachedWithMeta("sie2", 1_000, async () => "new", { staleIfErrorMs: 60_000 })).toEqual({
        value: "new",
        retrievedAt: 105_000,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
