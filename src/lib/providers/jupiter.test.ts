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

  it("holders degrade to null with 401 (Analyst-only endpoint)", async () => {
    stubFetch(() => json({ error: "Access denied" }, 401));
    const { topHolders } = await import("./coingecko");
    expect(await topHolders("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN")).toBeNull();
  });

  it("parses the keyless mirror’s string numerics in the token snapshot", async () => {
    stubFetch(() =>
      json({
        data: {
          attributes: {
            address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
            name: "Jupiter",
            symbol: "JUP",
            price_usd: "0.2013632474",
            total_reserve_in_usd: "3161325.75",
            fdv_usd: "1381650977.59",
            volume_usd: { h24: "3326276.28" },
            coingecko_coin_id: "jupiter-exchange-solana",
          },
        },
      }),
    );
    const { tokenSnapshot } = await import("./coingecko");
    const s = await tokenSnapshot("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    expect(s).toMatchObject({
      priceUsd: 0.2013632474,
      reserveUsd: 3161325.75,
      volumeUsd24h: 3326276.28,
      coingeckoId: "jupiter-exchange-solana",
    });
  });
});
