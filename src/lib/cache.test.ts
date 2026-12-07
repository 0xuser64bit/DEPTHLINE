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
    expect(cacheStats().entries).toBeLessThanOrEqual(2049);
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
});
