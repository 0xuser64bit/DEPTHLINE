import { afterEach, describe, expect, it, vi } from "vitest";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (url: string, init: RequestInit = {} as RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("jupiter adapter (fixtures)", () => {
  it("build quote (onchain-dex) parses legs + impact; ignores swap instructions", async () => {
    stubFetch((url) => {
      expect(url).toContain("/swap/v2/build");
      expect(url).toContain("taker=");
      return json({
        inputMint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        inAmount: "500000000",
        outAmount: "57097025",
        otherAmountThreshold: "56811540",
        slippageBps: 50,
        priceImpactPct: "0.0022904669392205771031127776",
        routePlan: [
          { percent: 96.56, swapInfo: { ammKey: "a", label: "Whirlpool", inputMint: "x", outputMint: "y", inAmount: "1", outAmount: "2" } },
          { percent: 3.44, swapInfo: { ammKey: "b", label: "Whirlpool", inputMint: "x", outputMint: "y", inAmount: "3", outAmount: "4" } },
        ],
        computeBudgetInstructions: [],
        swapInstruction: {},
      });
    });
    const { quote } = await import("./jupiter");
    const q = await quote({
      inputMint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
      outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      amountRaw: "500000000",
      slippageBps: 50,
      engine: "onchain-dex",
    });
    expect(q.outAmountRaw).toBe("57097025");
    expect(q.engine).toBe("onchain-dex");
    expect(q.legs).toHaveLength(2);
    expect(q.legs[0]).toMatchObject({ label: "Whirlpool", percent: 96.56 });
    expect(q.priceImpactPct).toBeCloseTo(0.00229, 5);
    expect(q.router).toBeNull();
  });

  it("order quote surfaces RFQ router (jupiterz) — never hidden", async () => {
    stubFetch((url) => {
      expect(url).toContain("/swap/v2/order");
      return json({
        router: "jupiterz",
        inAmount: "500000000",
        outAmount: "57061593",
        priceImpactPct: "-0.002890829436629711",
        routePlan: [
          { percent: 100, bps: 10000, swapInfo: { ammKey: "mm", label: "JupiterZ", inputMint: "x", outputMint: "y", inAmount: "5", outAmount: "6" } },
        ],
      });
    });
    const { quote } = await import("./jupiter");
    const q = await quote({
      inputMint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
      outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      amountRaw: "500000000",
      slippageBps: 50,
      engine: "aggregated-rfq",
    });
    expect(q.router).toBe("jupiterz");
    expect(q.legs[0].label).toBe("JupiterZ");
  });

  it("no-route error body maps to NoRouteError", async () => {
    stubFetch(() => json({ error: "Failed to get route", errorCode: "600" }));
    const { quote, NoRouteError } = await import("./jupiter");
    await expect(
      quote({
        inputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        outputMint: "4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4",
        amountRaw: "1000000",
        slippageBps: 50,
        engine: "onchain-dex",
      }),
    ).rejects.toThrow(NoRouteError);
  });

  it("HTTP 400 “No routes found” also maps to NoRouteError", async () => {
    stubFetch(() => json({ error: "No routes found" }, 400));
    const { quote, NoRouteError } = await import("./jupiter");
    await expect(
      quote({
        inputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        outputMint: "4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4",
        amountRaw: "1000000",
        slippageBps: 50,
        engine: "onchain-dex",
      }),
    ).rejects.toThrow(NoRouteError);
  });

  it("price v3 returns sourced prices keyed by mint", async () => {
    stubFetch((url) => {
      expect(url).toContain("/price/v3");
      return json({ EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { usdPrice: 0.999477, blockId: 477724714, decimals: 6 } });
    });
    const { referencePrices } = await import("./jupiter");
    const p = await referencePrices(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"]);
    expect(p["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"]).toMatchObject({ usdPrice: 0.999477 });
    expect(p["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"].retrievedAt).toBeTypeOf("number");
  });

  it("drops an unpriced mint instead of failing the whole batch", async () => {
    const A = "A".repeat(32);
    const B = "B".repeat(32);
    stubFetch(() => json({ [A]: { usdPrice: 0.5 }, [B]: { usdPrice: null } }));
    const { referencePrices } = await import("./jupiter");
    const p = await referencePrices([A, B]);
    expect(p[A].usdPrice).toBe(0.5);
    expect(p[B]).toBeUndefined();
  });

  it("caches reference prices independent of mint order", async () => {
    const A = "C".repeat(32);
    const B = "D".repeat(32);
    const mock = stubFetch(() => json({ [A]: { usdPrice: 1 }, [B]: { usdPrice: 2 } }));
    const { referencePrices } = await import("./jupiter");
    await referencePrices([A, B]);
    await referencePrices([B, A]);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("searches tokens by name and drops malformed, blank or duplicate rows", async () => {
    const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
    const mock = stubFetch((url) => {
      expect(url).toContain("/tokens/v2/search?query=bonk%20coin");
      return json([
        { id: "not-a-mint", name: "Bad", symbol: "BAD", decimals: 6 },
        { id: BONK, name: " Bonk ", symbol: " Bonk ", decimals: 5, usdPrice: 0.0000017, liquidity: 5_000_000, icon: "https://x/i.png" },
        { id: BONK, name: "duplicate", symbol: "DUP", decimals: 5 },
        { id: JUP, name: "Jupiter", symbol: "JUP", decimals: 6, usdPrice: null, liquidity: null },
      ]);
    });
    const { searchTokens } = await import("./jupiter");
    const hits = await searchTokens(" bonk coin ");
    expect(mock).toHaveBeenCalledTimes(1);
    expect(hits).toEqual([
      { address: BONK, symbol: "Bonk", name: "Bonk", icon: "https://x/i.png", usdPrice: 0.0000017, liquidityUsd: 5_000_000 },
      { address: JUP, symbol: "JUP", name: "Jupiter", icon: undefined, usdPrice: undefined, liquidityUsd: undefined },
    ]);
    // same query in different casing reuses the cached read
    await searchTokens("BONK COIN");
    expect(mock).toHaveBeenCalledTimes(1);
    // a match's identity is already cached for /api/mint after navigation
    const { tokenMeta } = await import("./jupiter");
    const meta = await tokenMeta(BONK);
    expect(meta).toMatchObject({ address: BONK, symbol: "Bonk", decimals: 5 });
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

describe("coingecko adapter (fixtures, keyless)", () => {
  it("maps pools from JSON:API shape", async () => {
    stubFetch((url) => {
      expect(url).toContain("api.geckoterminal.com");
      expect(url).toContain("/networks/solana/tokens/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN/pools");
      return json({
        data: [
          {
            id: "solana_p1",
            attributes: {
              address: "pool1",
              name: "JUP / SOL",
              base_token_price_usd: 0.186,
              reserve_in_usd: 1_234_567,
              volume_usd: { h24: 4242 },
              created_at: "2023-01-01T00:00:00Z",
            },
            relationships: { dex: { data: { id: "orca" } } },
          },
        ],
      });
    });
    const { tokenPools } = await import("./coingecko");
    const pools = await tokenPools("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    expect(pools![0]).toMatchObject({
      address: "pool1",
      dex: "orca",
      reserveUsd: 1_234_567,
      volumeUsd24h: 4242,
    });
    const provenance = pools![0].provenance;
    expect(provenance.kind).toBe("coingecko");
    if (provenance.kind === "coingecko") {
      expect(provenance.plan).toBe("keyless-mirror");
    }
  });

  it("demo tier skips the Analyst-only holders endpoint instead of spending a request", async () => {
    const mock = stubFetch(() => json({ error: "Access denied" }, 401));
    vi.stubEnv("COINGECKO_API_KEY", "CG-demo");
    vi.stubEnv("COINGECKO_API_TIER", "demo");
    vi.resetModules();
    const { topHolders } = await import("./coingecko");
    expect(await topHolders("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN")).toBeNull();
    expect(mock).not.toHaveBeenCalled();
  });

  it("Analyst tier still degrades to null on a 401 holders response", async () => {
    const mock = stubFetch(() => json({ error: "Access denied" }, 401));
    vi.stubEnv("COINGECKO_API_KEY", "analyst-key");
    vi.stubEnv("COINGECKO_API_TIER", "analyst");
    vi.resetModules();
    const { topHolders } = await import("./coingecko");
    expect(await topHolders("JUPYiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN")).toBeNull();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it("reads honeypot, GT score and holder distribution from /tokens/{mint}/info", async () => {
    // Shape verified live against the keyless mirror (Dec 2026): the flag is
    // a "yes" | "no" | "unknown" string and the distribution is stringly typed.
    const fetchMock = stubFetch(() =>
      json({
        data: {
          attributes: {
            address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
            name: "dogwifhat",
            symbol: "$WIF",
            coingecko_coin_id: "dogwifcoin",
            gt_score: 78.41,
            is_honeypot: "yes",
            holders: {
              count: 264951,
              distribution_percentage: { top_10: "44.8983", "11_20": "11.1721", "21_40": "13.9524", rest: "29.9772" },
              last_updated: "2026-12-10T02:46:24Z",
            },
          },
        },
      }),
    );
    const { tokenInfo } = await import("./coingecko");
    const info = await tokenInfo("EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm");
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/tokens\/EKpQ[^/]+\/info$/);
    expect(info).toMatchObject({
      symbol: "$WIF",
      gtScore: 78.41,
      honeypot: true,
      coingeckoId: "dogwifcoin",
      holders: { count: 264951, top10Pct: 44.8983, updatedAt: Date.parse("2026-12-10T02:46:24Z") },
    });
  });

  it("treats an \"unknown\" honeypot answer as no evidence, not as false", async () => {
    stubFetch(() =>
      json({
        data: { attributes: { address: "x", name: "X", symbol: "X", is_honeypot: "unknown", holders: null } },
      }),
    );
    const { tokenInfo } = await import("./coingecko");
    const info = await tokenInfo("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    expect(info?.honeypot).toBeNull();
    expect(info?.holders).toBeNull();
  });

  it("serves a display price from a fresh token search without a second request", async () => {
    const fetchMock = stubFetch(() => json({}));
    const { displayPrice } = await import("./jupiter");
    const meta = {
      address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      symbol: "JUP",
      name: "Jupiter",
      decimals: 6,
      liquidityUsd: null,
      organicScore: null,
      organicScoreLabel: null,
      tokenProgram: null,
      usdPrice: 0.2051,
      priceBlockId: 479636493,
      retrievedAt: Date.now(),
    };
    const p = await displayPrice(meta.address, meta);
    expect(p).toMatchObject({ usdPrice: 0.2051, blockId: 479636493, endpoint: "/tokens/v2/search" });
    expect(fetchMock).not.toHaveBeenCalled();

    // a search older than the price TTL is never shown as current
    fetchMock.mockImplementation(async () => json({ [meta.address]: { usdPrice: 0.3, blockId: 1 } }));
    const stale = await displayPrice(meta.address, { ...meta, retrievedAt: Date.now() - 60_000 });
    expect(stale).toMatchObject({ usdPrice: 0.3, endpoint: "/price/v3" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/price/v3");
  });
});
