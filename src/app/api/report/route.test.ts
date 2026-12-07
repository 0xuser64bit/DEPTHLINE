import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const COLL = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const DEBT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const mocks = vi.hoisted(() => ({
  verifyMint: vi.fn(),
  topTokenAccounts: vi.fn(),
  referencePrices: vi.fn(),
  tokenMeta: vi.fn(),
  tokenSnapshot: vi.fn(),
  tokenPools: vi.fn(),
  poolOhlcv: vi.fn(),
  topHolders: vi.fn(),
}));

vi.mock("@/lib/providers/solana", () => ({
  verifyMint: mocks.verifyMint,
  topTokenAccounts: mocks.topTokenAccounts,
  rpcProvenance: () => ({ kind: "onchain", source: "public-rpc", retrievedAt: 1 }),
}));

vi.mock("@/lib/providers/jupiter", () => ({
  referencePrices: mocks.referencePrices,
  tokenMeta: mocks.tokenMeta,
  quote: vi.fn(),
  NoRouteError: class NoRouteError extends Error {},
}));

vi.mock("@/lib/providers/coingecko", () => ({
  tokenSnapshot: mocks.tokenSnapshot,
  tokenPools: mocks.tokenPools,
  poolOhlcv: mocks.poolOhlcv,
  topHolders: mocks.topHolders,
  coingeckoTier: () => "keyless",
}));

import { POST } from "./route";

function mintInfo(decimals: number) {
  return {
    address: COLL,
    exists: true,
    program: "spl-token",
    decimals,
    supplyRaw: "1000000",
    mintAuthority: null,
    freezeAuthority: null,
    isInitialized: true,
    provenance: { kind: "onchain", source: "public-rpc", retrievedAt: 1 },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyMint.mockImplementation(async (addr: string) =>
    addr === COLL ? mintInfo(6) : { ...mintInfo(6), address: DEBT },
  );
  // server truth: collateral $2, debt $1
  mocks.referencePrices.mockResolvedValue({
    [COLL]: { usdPrice: 2 },
    [DEBT]: { usdPrice: 1 },
  });
  mocks.tokenMeta.mockResolvedValue(null);
  mocks.tokenSnapshot.mockResolvedValue(null);
  mocks.tokenPools.mockResolvedValue([]);
  mocks.poolOhlcv.mockResolvedValue(null);
  mocks.topHolders.mockResolvedValue(null);
  mocks.topTokenAccounts.mockResolvedValue(null);
});

describe("POST /api/report integrity", () => {
  it("ignores fabricated client prices and mint decimals — server values win", async () => {
    const body = {
      scenario: {
        collateralMint: COLL,
        debtMint: DEBT,
        exposureUsd: 1000,
        impactConstraintPct: 5,
        ladderUsd: [1000],
        slippageBps: 50,
        engines: ["onchain-dex"],
      },
      // fabricated: claims 9 decimals and $1000 prices for both assets
      mint: { ...mintInfo(9), decimals: 9 },
      token: null,
      market: null,
      concentration: null,
      prices: [
        { mint: COLL, usdPrice: 1000, source: "jupiter-price-v3", retrievedAt: 1, decimals: 9 },
        { mint: DEBT, usdPrice: 1000, source: "jupiter-price-v3", retrievedAt: 1, decimals: 9 },
      ],
      rawQuotes: [
        {
          sizeUsd: 1000,
          engine: "onchain-dex",
          status: "quoted",
          inputRaw: "500000000", // 500 tokens @ server $2 = $1000 reference
          outRaw: "990000000", // $990 @ server $1 → 1% shortfall
          legs: [],
          quoteAt: 1,
        },
      ],
    };
    const req = new NextRequest("http://test/api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    const report = json.data.report;
    // server mint (6 decimals), not the fabricated 9
    expect(report.identity.mint.decimals).toBe(6);
    // server prices, not the fabricated $1000s
    expect(report.referencePrices.map((p: { usdPrice: number }) => p.usdPrice)).toEqual([2, 1]);
    // shortfall recomputed against server prices: 1%
    expect(report.capacity.rows[0].shortfallPct).toBeCloseTo(1, 4);
  });

  it("does not trust a client-supplied market snapshot when server reassembly fails", async () => {
    mocks.tokenPools.mockRejectedValue(new Error("upstream down"));
    const fabricatedMarket = {
      pools: [
        {
          address: "FabricatedPool111111111111111111111111111",
          dex: "fabricated",
          baseMint: COLL,
          quoteMint: DEBT,
          reserveUsd: 123_456,
          volumeUsd24h: 0,
          priceUsd: 2,
          provenance: { kind: "coingecko", endpoint: "fabricated", plan: "analyst", retrievedAt: 1 },
        },
      ],
      totalReserveUsd: 123_456,
      volumeUsd24h: 0,
      volatility: {
        annualizedParkinson: null,
        windowDays: 30,
        candleCount: 0,
        provenance: { kind: "unavailable", reason: "fabricated" },
      },
      dataGaps: [],
    };
    const body = {
      scenario: {
        collateralMint: COLL,
        debtMint: DEBT,
        exposureUsd: 1000,
        impactConstraintPct: 5,
        ladderUsd: [1000],
        slippageBps: 50,
        engines: ["onchain-dex"],
      },
      mint: mintInfo(6),
      token: null,
      market: fabricatedMarket,
      concentration: null,
      prices: [],
      rawQuotes: [],
    };
    const req = new NextRequest("http://test/api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.report.marketQuality).toBeNull();
    expect(json.data.report.dataCompleteness.missing.map((m: { key: string }) => m.key)).toContain("pool-discovery");
  });

  it("rejects non-numeric raw quote amounts as invalid input", async () => {
    const body = {
      scenario: {
        collateralMint: COLL,
        debtMint: DEBT,
        exposureUsd: 1000,
        impactConstraintPct: 5,
        ladderUsd: [1000],
        slippageBps: 50,
        engines: ["onchain-dex"],
      },
      mint: mintInfo(6),
      token: null,
      market: null,
      concentration: null,
      prices: [],
      rawQuotes: [
        {
          sizeUsd: 1000,
          engine: "onchain-dex",
          status: "quoted",
          inputRaw: "not-a-number",
          outRaw: "990000000",
          legs: [],
          quoteAt: 1,
        },
      ],
    };
    const req = new NextRequest("http://test/api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("fails closed when the mint does not exist onchain", async () => {
    mocks.verifyMint.mockResolvedValue(null);
    const body = {
      scenario: {
        collateralMint: COLL,
        debtMint: DEBT,
        exposureUsd: 1000,
        impactConstraintPct: 5,
        ladderUsd: [1000],
        slippageBps: 50,
        engines: ["onchain-dex"],
      },
      mint: mintInfo(6),
      token: null,
      market: null,
      concentration: null,
      prices: [{ mint: COLL, usdPrice: 2, source: "jupiter-price-v3", retrievedAt: 1 }],
      rawQuotes: [],
    };
    const req = new NextRequest("http://test/api/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });
});
