import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ladderEvents, type LadderEvent } from "@/lib/ladder-stream";

const COLL = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const DEBT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const mocks = vi.hoisted(() => ({
  verifyMint: vi.fn(),
  topTokenAccounts: vi.fn(),
  referencePrices: vi.fn(),
  tokenMeta: vi.fn(),
  quote: vi.fn(),
  tokenInfo: vi.fn(),
  tokenPools: vi.fn(),
  poolOhlcv: vi.fn(),
  topHolders: vi.fn(),
}));

vi.mock("@/lib/providers/solana", () => ({
  verifyMint: mocks.verifyMint,
  topTokenAccounts: mocks.topTokenAccounts,
  holderSnapshotSupported: () => false,
  rpcProvenance: () => ({ kind: "onchain", source: "public-rpc", retrievedAt: 1 }),
}));

vi.mock("@/lib/providers/jupiter", () => ({
  referencePrices: mocks.referencePrices,
  tokenMeta: mocks.tokenMeta,
  quote: mocks.quote,
  NoRouteError: class NoRouteError extends Error {},
}));

vi.mock("@/lib/providers/coingecko", () => ({
  tokenInfo: mocks.tokenInfo,
  tokenPools: mocks.tokenPools,
  poolOhlcv: mocks.poolOhlcv,
  topHolders: mocks.topHolders,
  coingeckoTier: () => "keyless",
}));

import { POST } from "./route";

const mintInfo = (address: string) => ({
  address,
  exists: true,
  program: "spl-token",
  decimals: 6,
  supplyRaw: "1000000",
  mintAuthority: null,
  freezeAuthority: null,
  isInitialized: true,
  provenance: { kind: "onchain", source: "public-rpc", retrievedAt: 1 },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyMint.mockImplementation(async (addr: string) => mintInfo(addr));
  // collateral $2, debt $1
  mocks.referencePrices.mockResolvedValue({
    [COLL]: { usdPrice: 2, retrievedAt: 1 },
    [DEBT]: { usdPrice: 1, retrievedAt: 1 },
  });
  // every quote returns 99% of the reference value: 1% execution cost
  mocks.quote.mockImplementation(async ({ amountRaw }: { amountRaw: string }) => ({
    inAmountRaw: amountRaw,
    outAmountRaw: String((BigInt(amountRaw) * 2n * 99n) / 100n),
    priceImpactPct: 0.01,
    legs: [{ label: "Whirlpool", percent: 100, ammKey: "a" }],
    router: null,
    engine: "onchain-dex",
    quoteAt: 2,
    slippageBps: 50,
  }));
  mocks.tokenMeta.mockResolvedValue(null);
  mocks.tokenInfo.mockResolvedValue(null);
  mocks.tokenPools.mockResolvedValue([]);
  mocks.poolOhlcv.mockResolvedValue(null);
  mocks.topHolders.mockResolvedValue(null);
  mocks.topTokenAccounts.mockResolvedValue(null);
});

async function run(ladderUsd: number[], context?: unknown): Promise<LadderEvent[]> {
  const req = new NextRequest("http://test/api/ladder", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `t-${Math.random()}` },
    body: JSON.stringify({
      collateralMint: COLL,
      debtMint: DEBT,
      exposureUsd: 5000,
      impactConstraintPct: 5,
      ladderUsd,
      slippageBps: 50,
      engines: ["onchain-dex"],
      ...(context === undefined ? {} : { context }),
    }),
  });
  const res = await POST(req);
  expect(res.status).toBe(200);
  const events: LadderEvent[] = [];
  for await (const e of ladderEvents(res.body!)) events.push(e);
  return events;
}

describe("POST /api/ladder", () => {
  it("ends with the assembled reading, priced at the run's own reference prices", async () => {
    const events = await run([1000, 5000]);
    expect(events.map((e) => e.type)).toEqual(["mints", "meta", "price", "row", "row", "capacity", "report"]);
    const last = events[events.length - 1];
    if (last.type !== "report") throw new Error("no report");
    expect(last.id).toMatch(/^[a-z0-9]{12}$/);
    expect(last.report.verdict).toBe("capacity_sufficient");
    // the streamed rows and the reading's rows are the same numbers
    const streamed = events.flatMap((e) => (e.type === "row" ? [e.row.shortfallPct] : []));
    expect(last.report.capacity.rows.map((r) => r.shortfallPct)).toEqual(streamed);
    expect(streamed[0]).toBeCloseTo(1, 6);
    // one price read for the whole run: none re-fetched for the reading
    expect(mocks.referencePrices).toHaveBeenCalledTimes(1);
  });

  it("assembles the reading from the context the page holds, without reading it again", async () => {
    const cg = { kind: "coingecko", endpoint: "/onchain/networks/solana/tokens/{mint}/info", plan: "keyless-mirror", retrievedAt: 1 } as const;
    const context = {
      token: { address: COLL, symbol: "JUP", name: "Jupiter", provenance: cg },
      market: {
        pools: [{ address: "P", dex: "orca", baseMint: COLL, quoteMint: "unknown", reserveUsd: 900_000, volumeUsd24h: 1, priceUsd: 2, provenance: cg }],
        totalReserveUsd: 900_000,
        volumeUsd24h: 1,
        volatility: { annualizedParkinson: null, windowDays: 30, candleCount: 0, provenance: cg },
        dataGaps: [],
      },
      concentration: { accounts: [], top5SharePct: null, top10SharePct: 44.9, basis: "coingecko-distribution", holderCount: 264951, provenance: cg },
    };
    const events = await run([1000], context);
    const last = events[events.length - 1];
    if (last.type !== "report") throw new Error("no report");
    expect(last.report.concentration?.top10SharePct).toBe(44.9);
    expect(last.report.marketQuality?.totalReserveUsd).toBe(900_000);
    expect(last.report.identity.token?.symbol).toBe("JUP");
    // nothing the page already had was fetched again
    expect(mocks.tokenInfo).not.toHaveBeenCalled();
    expect(mocks.tokenPools).not.toHaveBeenCalled();
    expect(mocks.tokenMeta).not.toHaveBeenCalled();
  });

  it("reads the context itself when the page sends none, or a malformed one", async () => {
    await run([1000], { market: "not a market" });
    expect(mocks.tokenPools).toHaveBeenCalledTimes(1);
    expect(mocks.tokenInfo).toHaveBeenCalled();
  });

  it("emits no reading when the run fails before any price", async () => {
    mocks.referencePrices.mockResolvedValue({});
    const events = await run([1000]);
    expect(events.map((e) => e.type)).toEqual(["mints", "meta", "error"]);
  });
});
