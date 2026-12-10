import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ProviderError, fetchJson } from "./http";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchJson", () => {
  it("stops a retry backoff immediately when the caller aborts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 429 })),
    );
    const ctrl = new AbortController();
    const started = Date.now();
    const p = fetchJson("http://test/thing", z.unknown(), {
      label: "test",
      init: { signal: ctrl.signal },
    });
    await Promise.resolve();
    ctrl.abort();
    await expect(p).rejects.toThrow(/aborted/);
    // A full backoff would be ≥1s; abort must not wait for it.
    expect(Date.now() - started).toBeLessThan(900);
  });

  it("does not retry a 4xx client error", async () => {
    const mock = vi.fn(async () => new Response("nope", { status: 400 }));
    vi.stubGlobal("fetch", mock);
    await expect(fetchJson("http://test/thing", z.unknown(), { label: "test" })).rejects.toThrow(/400/);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("on429: throw fails at once with the upstream's hint instead of retrying", async () => {
    const mock = vi.fn(async () => new Response("", { status: 429, headers: { "retry-after": "12" } }));
    vi.stubGlobal("fetch", mock);
    const err = await fetchJson("http://test/thing", z.unknown(), { label: "test", on429: "throw" }).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.status).toBe(429);
    expect(err.retryAfterMs).toBe(12_000);
    expect(mock).toHaveBeenCalledTimes(1);
  });
});
