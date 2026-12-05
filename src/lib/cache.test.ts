import { describe, expect, it, vi } from "vitest";
import { cacheGet, cacheSet, cached } from "./cache";

describe("cache", () => {
  it("stores and expires", async () => {
    vi.useFakeTimers();
    cacheSet("k", 1, 1000);
    expect(cacheGet("k")).toBe(1);
    vi.advanceTimersByTime(1500);
    expect(cacheGet("k")).toBeUndefined();
    vi.useRealTimers();
  });

  it("single-flight: concurrent calls share one fetch", async () => {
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
    expect(calls).toBe(1);
    expect(a).toBe(b);
    expect(c).toBe("v");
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
