import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The keyless GeckoTerminal mirror allows 10 calls a minute. These pin how
 * the adapter spends that budget: one burst for a page's reads, no retry
 * storm on a 429, a cooldown, and an older read served (with its own age)
 * rather than an empty panel.
 */

const MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

const POOLS = {
  data: [
    {
      id: "solana_pool1",
      attributes: { address: "pool1", name: "JUP / USDC", reserve_in_usd: "1000000", volume_usd: { h24: "50000" }, base_token_price_usd: "0.5" },
      relationships: { dex: { data: { id: "meteora" } } },
    },
  ],
};
const INFO = { data: { attributes: { address: MINT, name: "Jupiter", symbol: "JUP", is_honeypot: "no" } } };

function stubFetch(handler: (url: string) => Response) {
  const mock = vi.fn(async (url: string) => handler(url));
  vi.stubGlobal("fetch", mock);
  return mock;
}

beforeEach(() => {
  vi.stubEnv("COINGECKO_API_KEY", "");
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("coingecko adapter, keyless mirror", () => {
  it("sends a page's independent reads together instead of pacing them seconds apart", async () => {
    const mock = stubFetch((url) => (url.includes("/pools") ? json(POOLS) : json(INFO)));
    const { tokenPools, tokenInfo } = await import("./coingecko");
    const t0 = Date.now();
    const [pools, info] = await Promise.all([tokenPools(MINT), tokenInfo(MINT)]);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(pools?.[0]).toMatchObject({ address: "pool1", dex: "meteora", reserveUsd: 1_000_000 });
    expect(info?.honeypot).toBe(false);
    expect(mock).toHaveBeenCalledTimes(2);
    expect(String(mock.mock.calls[0][0])).toContain("api.geckoterminal.com");
  });

  it("a 429 is not retried: the mirror stands back and refuses further reads with a retry time", async () => {
    const mock = stubFetch(() => json({ status: { error_code: 429 } }, 429, { "retry-after": "0" }));
    const { tokenPools, tokenInfo } = await import("./coingecko");
    const { RateLimitError } = await import("@/lib/rate");
    const err = await tokenPools(MINT).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfterMs).toBe(30_000);
    expect(mock).toHaveBeenCalledTimes(1);
    // during the cooldown nothing reaches the upstream
    await expect(tokenInfo(MINT)).rejects.toBeInstanceOf(RateLimitError);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("serves the last good read, with its own retrieval time, when a refetch is refused", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_000_000);
    let limited = false;
    stubFetch(() => (limited ? json({}, 429) : json(POOLS)));
    const { tokenPools } = await import("./coingecko");
    const first = await tokenPools(MINT);
    expect(first?.[0].provenance).toMatchObject({ kind: "coingecko", plan: "keyless-mirror", retrievedAt: 1_000_000 });
    // past the 60s TTL, the upstream refuses
    vi.setSystemTime(1_000_000 + 5 * 60_000);
    limited = true;
    const second = await tokenPools(MINT);
    expect(second?.[0].reserveUsd).toBe(1_000_000);
    expect(second?.[0].provenance).toMatchObject({ retrievedAt: 1_000_000 });
  });
});
