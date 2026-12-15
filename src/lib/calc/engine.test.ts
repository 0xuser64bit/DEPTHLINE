import { describe, expect, it } from "vitest";
import { buildCapacity, defaultLadder, refinementTargets, roundSig } from "./capacity";
import { enrichQuote } from "./quote";
import { assess } from "./assessment";
import { parkinsonVolatility, totalReserveUsd } from "./market";
import { rawForUsd, usdValueOf } from "./price";
import type { MintVerification, PoolSummary, QuoteRow, ReferencePrice, Scenario } from "@/lib/types";

const COLL_REF: ReferencePrice = { mint: "C", usdPrice: 0.005, source: "jupiter-price-v3", retrievedAt: 1 };
const DEBT_REF: ReferencePrice = { mint: "D", usdPrice: 0.999477, source: "jupiter-price-v3", retrievedAt: 1 };

const scenario: Scenario = {
  collateralMint: "C",
  debtMint: "D",
  exposureUsd: 25_000,
  impactConstraintPct: 5,
  ladderUsd: [1000, 5000, 10_000, 25_000, 50_000],
  slippageBps: 50,
  engines: ["onchain-dex"],
};

const mint: MintVerification = {
  address: "C",
  exists: true,
  program: "spl-token",
  decimals: 6,
  supplyRaw: "1000000000000000",
  mintAuthority: null,
  freezeAuthority: null,
  isInitialized: true,
  provenance: { kind: "onchain", source: "helius", retrievedAt: 1 },
};

function row(overrides: Partial<QuoteRow> & { sizeUsd: number }): QuoteRow {
  return {
    engine: "onchain-dex",
    status: "quoted",
    quoteAt: Date.now(),
    ...overrides,
  } as QuoteRow;
}

/** a healthy row: sells sizeUsd of C into D with given shortfall % */
function healthy(sizeUsd: number, shortfallPct: number, legs = 3): QuoteRow {
  const inputRaw = rawForUsd(sizeUsd, COLL_REF.usdPrice, 6).toString();
  const inputUsd = usdValueOf(BigInt(inputRaw), COLL_REF.usdPrice, 6);
  const outRaw = rawForUsd(inputUsd * (1 - shortfallPct / 100), DEBT_REF.usdPrice, 6).toString();
  return enrichQuote(
    {
      sizeUsd,
      engine: "onchain-dex",
      inputRaw,
      outRaw,
      priceImpactPct: shortfallPct / 200,
      legs: Array.from({ length: legs }, (_, k) => ({ label: `AMM${k}`, percent: 100 / legs, ammKey: `k${k}` })),
      quoteAt: Date.now(),
    },
    { collateral: COLL_REF, debt: DEBT_REF },
    { collateral: 6, debt: 6 },
  );
}

describe("price sizing", () => {
  it("sizes raw input from USD under a reference price", () => {
    // $100 at $0.005/token = 20,000 tokens = 2×10^10 raw @ 6 decimals
    expect(rawForUsd(100, 0.005, 6)).toBe(20_000_000_000n);
  });

  it("values raw amounts", () => {
    expect(usdValueOf(20_000_000_000n, 0.005, 6)).toBeCloseTo(100, 8);
  });

  it("handles micro prices without losing magnitude", () => {
    // $50,000 at $0.0000123/token ≈ 4.065e9 tokens
    const raw = rawForUsd(50_000, 0.0000123, 9);
    expect(usdValueOf(raw, 0.0000123, 9)).toBeCloseTo(50_000, 0);
  });
});

describe("quote enrichment", () => {
  it("computes shortfall from raw amounts and sourced prices", () => {
    const r = healthy(10_000, 2.5);
    expect(r.status).toBe("quoted");
    expect(r.shortfallPct).toBeCloseTo(2.5, 6);
    expect(r.referenceOutputUsd).toBeCloseTo(10_000, 4);
    expect(r.outputUsd).toBeCloseTo(9750, 3);
  });

  it("keeps negative shortfall (better-than-reference routing)", () => {
    const r = healthy(1000, -0.3);
    expect(r.shortfallPct).toBeLessThan(0);
  });

  it("distinguishes API price impact from computed shortfall", () => {
    const r = healthy(5000, 1);
    expect(r.apiPriceImpactPct).not.toBeNull();
    expect(r.apiPriceImpactPct).not.toBeCloseTo(r.shortfallPct!, 6);
  });

  it("failed quotes carry the error and no numbers", () => {
    const r = enrichQuote(
      { sizeUsd: 25_000, engine: "onchain-dex", inputRaw: "1", outRaw: undefined, legs: [], quoteAt: 1, status: "failed", error: "upstream 502" },
      { collateral: COLL_REF, debt: DEBT_REF },
      { collateral: 6, debt: 6 },
    );
    expect(r.status).toBe("failed");
    expect(r.shortfallPct).toBeUndefined();
    expect(r.error).toBe("upstream 502");
  });

  it("missing reference price is a failure, never a zero", () => {
    const r = enrichQuote(
      { sizeUsd: 1000, engine: "onchain-dex", inputRaw: "1", outRaw: "1", legs: [], quoteAt: 1 },
      { collateral: COLL_REF }, // debt price missing
      { collateral: 6, debt: 6 },
    );
    expect(r.status).toBe("failed");
  });

  it("values worst-case output with verified debt decimals (9-dec SOL, not /1e6)", () => {
    const r = enrichQuote(
      {
        sizeUsd: 1000,
        engine: "onchain-dex",
        inputRaw: "1200000",
        outRaw: "1200000000", // 1.2 SOL @ $2 (debt price below) — debt ref price overridden next
        otherRaw: "1140000000", // 1.14 SOL worst case → $2.28 at $2/SOL? no: debt usdPrice=2
        legs: [],
        quoteAt: 1,
      },
      { collateral: COLL_REF, debt: { ...DEBT_REF, usdPrice: 2 } },
      { collateral: 6, debt: 9 },
    );
    // 1.14 tokens × $2 = $2.28 (the old UI divided raw by 1e6 → $1,140)
    expect(r.worstCaseUsd).toBeCloseTo(2.28, 6);
  });

  it("decimal mismatch against the verified mint excludes the row", () => {
    const r = enrichQuote(
      { sizeUsd: 1000, engine: "onchain-dex", inputRaw: "1", outRaw: "1", legs: [], quoteAt: 1 },
      { collateral: { ...COLL_REF, decimals: 9 }, debt: DEBT_REF },
      { collateral: 6, debt: 6 },
    );
    expect(r.status).toBe("failed");
    expect(r.error).toContain("decimal mismatch");
  });
});

describe("capacity", () => {
  it("marks cliff and uncovered amount", () => {
    const rows = [healthy(1000, 0.5), healthy(5000, 1.2), healthy(10_000, 2), healthy(25_000, 6.1), healthy(50_000, 9.7)];
    const cap = buildCapacity(rows, 25_000, 5);
    expect(cap.maxObservedPassingUsd).toBe(10_000);
    expect(cap.cliffIndex).toBe(3);
    expect(cap.uncoveredUsd).toBe(15_000);
    expect(cap.boundNote).toContain("25,000");
  });

  it("bound note when the largest size passes — no invented maximum", () => {
    const rows = [healthy(1000, 0.1), healthy(50_000, 0.5)];
    const cap = buildCapacity(rows, 10_000, 5);
    expect(cap.maxObservedPassingUsd).toBe(50_000);
    expect(cap.boundNote).toContain("unknown");
    expect(cap.uncoveredUsd).toBe(0);
  });

  it("no passing sizes at all", () => {
    const cap = buildCapacity([healthy(1000, 20), healthy(5000, 30)], 25_000, 5);
    expect(cap.maxObservedPassingUsd).toBeNull();
    expect(cap.uncoveredUsd).toBeNull();
  });

  it("bound note stays honest when a smaller size fails but the largest passes", () => {
    const rows = [healthy(1000, 6), healthy(5000, 2)];
    const cap = buildCapacity(rows, 10_000, 5);
    expect(cap.cliffIndex).toBe(0);
    expect(cap.boundNote).toContain("non-monotonic");
    expect(cap.boundNote).not.toContain("all tested sizes");
  });

  it("largest-size pass is recognized across lanes, not only on the last row", () => {
    const dexFail = { ...healthy(50000, 9), engine: "onchain-dex" as const };
    const rfqPass = { ...healthy(50000, 1), engine: "aggregated-rfq" as const };
    const cap = buildCapacity([healthy(1000, 0.5), dexFail, rfqPass], 10_000, 5);
    expect(cap.maxObservedPassingUsd).toBe(50000);
    expect(cap.boundNote).toContain("unknown");
  });

  it("cliff can be non-monotonic (larger size may route better)", () => {
    const rows = [healthy(1000, 6), healthy(5000, 2), healthy(10_000, 8)];
    const cap = buildCapacity(rows, 10_000, 5);
    expect(cap.cliffIndex).toBe(0);
    expect(cap.maxObservedPassingUsd).toBe(5000);
  });

  it("refinement targets are geometric between pass and fail", () => {
    const t = refinementTargets(10_000, 25_000, 3);
    expect(t.length).toBe(3);
    expect(t[0]).toBeGreaterThan(10_000);
    expect(t[2]).toBeLessThan(25_000);
    expect(roundSig(12_345, 3)).toBe(12_300);
  });
});

describe("market metrics", () => {
  const pool = (a: string, r: number): PoolSummary => ({
    address: a,
    dex: "x",
    baseMint: "C",
    quoteMint: "D",
    reserveUsd: r,
    volumeUsd24h: 0,
    priceUsd: 0,
    provenance: { kind: "coingecko", endpoint: "pools", plan: "keyless-mirror", retrievedAt: 1 },
  });

  it("dedupes pools (no double-counting)", () => {
    const t = totalReserveUsd([pool("A", 100), pool("A", 90), pool("B", 50)]);
    expect(t).toBe(150);
  });

  it("parkinson volatility needs ≥5 candles", () => {
    expect(parkinsonVolatility(null).annualizedParkinson).toBeNull();
    const candles = Array.from({ length: 5 }, (_, i) => ({ t: i, o: 1, h: 1.1, l: 0.9, c: 1, v: 10 }));
    const v = parkinsonVolatility(candles);
    expect(v.annualizedParkinson).toBeGreaterThan(0);
    expect(parkinsonVolatility(candles.slice(0, 4)).annualizedParkinson).toBeNull();
  });

  it("states the window the candles cover, not a fixed one", () => {
    const DAY = 86_400_000;
    // 90 daily candles, two of them missing (a quiet pool skips days)
    const candles = Array.from({ length: 90 }, (_, i) => ({ t: 1_700_000_000_000 + i * DAY, o: 1, h: 1.1, l: 0.9, c: 1, v: 10 })).filter(
      (_, i) => i !== 10 && i !== 40,
    );
    const v = parkinsonVolatility(candles);
    expect(v.windowDays).toBe(90);
    expect(v.candleCount).toBe(88);
    expect(parkinsonVolatility(null).windowDays).toBe(0);
  });

  it("never reports infinite volatility when a candle low is zero", () => {
    const candles = Array.from({ length: 6 }, (_, i) => ({ t: i, o: 1, h: 1.1, l: i === 0 ? 0 : 0.9, c: 1, v: 10 }));
    const v = parkinsonVolatility(candles);
    expect(v.annualizedParkinson).not.toBeNull();
    expect(Number.isFinite(v.annualizedParkinson!)).toBe(true);
    const allZeroLows = Array.from({ length: 6 }, (_, i) => ({ t: i, o: 0, h: 1, l: 0, c: 0, v: 1 }));
    expect(parkinsonVolatility(allZeroLows).annualizedParkinson).toBeNull();
  });
});

describe("assessment verdicts", () => {
  const base = {
    scenario,
    mint,
    token: null,
    prices: [COLL_REF, DEBT_REF],
    market: null,
    concentration: null,
  };

  it("no_executable_route when every size is no_route", () => {
    const rows = [row({ sizeUsd: 1000, status: "no_route" }), row({ sizeUsd: 25_000, status: "no_route" })];
    const a = assess({ ...base, capacity: buildCapacity(rows, scenario.exposureUsd, 5) });
    expect(a.verdict).toBe("no_executable_route");
    const f = a.findings.find((f) => f.id === "capacity.no-route")!;
    expect(f.evidence.find((e) => e.label === "routes requested")?.provenance).toMatchObject({
      kind: "jupiter",
      endpoint: "/swap/v2/build",
    });
    // an aggregated-lane run cites the endpoint it actually called
    const aggregated = assess({
      ...base,
      scenario: { ...scenario, engines: ["aggregated-rfq"] },
      capacity: buildCapacity(
        rows.map((r) => ({ ...r, engine: "aggregated-rfq" as const })),
        scenario.exposureUsd,
        5,
      ),
    });
    expect(aggregated.findings.find((x) => x.id === "capacity.no-route")!.evidence[1].provenance).toMatchObject({
      endpoint: "/swap/v2/order",
    });
  });

  it("cites the quote formula for the derived cost at exposure", () => {
    const rows = [healthy(1000, 0.5), healthy(25_000, 6), healthy(50_000, 9)];
    const a = assess({ ...base, capacity: buildCapacity(rows, 25_000, 5) });
    const f = a.findings.find((x) => x.id === "capacity.observed")!;
    const cost = f.evidence.find((e) => e.label === "cost at $25,000")!;
    expect(cost.value).toBe("6%");
    expect(cost.provenance).toEqual({ kind: "derived", spec: "CALCULATIONS.md §3" });
  });

  it("insufficient_data when provider failures dominate", () => {
    const rows = [row({ sizeUsd: 1000, status: "failed", error: "502" }), row({ sizeUsd: 25_000, status: "failed", error: "502" })];
    const a = assess({ ...base, capacity: buildCapacity(rows, scenario.exposureUsd, 5) });
    expect(a.verdict).toBe("insufficient_data");
  });

  it("capacity_partial with uncovered finding", () => {
    const rows = [healthy(1000, 0.5), healthy(5000, 2), healthy(10_000, 4), healthy(25_000, 8)];
    const a = assess({ ...base, capacity: buildCapacity(rows, scenario.exposureUsd, 5) });
    expect(a.verdict).toBe("capacity_partial");
    const f = a.findings.find((f) => f.id === "capacity.observed")!;
    expect(f.body).toContain("10,000");
  });

  it("capacity_sufficient when exposure ≤ largest passing", () => {
    const rows = [healthy(1000, 0.2), healthy(25_000, 0.5), healthy(50_000, 0.9)];
    const a = assess({ ...base, capacity: buildCapacity(rows, scenario.exposureUsd, 5) });
    expect(a.verdict).toBe("capacity_sufficient");
  });

  it("freeze authority is reported as a fact with no accusation", () => {
    const f = assess({ ...base, mint: { ...mint, freezeAuthority: "Auth1" }, capacity: buildCapacity([healthy(1000, 1)], 25_000, 5) });
    const freeze = f.findings.find((x) => x.id === "authority.freeze")!;
    expect(freeze.severity).toBe("caution");
    expect(freeze.body).toContain("not a judgment");
  });

  it("reads CoinGecko's holder distribution when no account list exists", () => {
    const provenance = { kind: "coingecko", endpoint: "/onchain/networks/solana/tokens/{mint}/info", plan: "keyless-mirror", retrievedAt: 1 } as const;
    const dist = (top10: number) => ({
      accounts: [],
      top5SharePct: null,
      top10SharePct: top10,
      basis: "coingecko-distribution" as const,
      holderCount: 264_951,
      provenance,
    });
    const cap = buildCapacity([healthy(1000, 1)], 25_000, 5);
    const low = assess({ ...base, concentration: dist(44.9), capacity: cap }).findings;
    expect(low.find((f) => f.id === "concentration.missing")).toBeUndefined();
    const f = low.find((x) => x.id === "concentration.top10")!;
    expect(f.title).toBe("Top 10 holders hold 44.9%");
    expect(f.severity).toBe("info");
    expect(f.evidence.map((e) => e.value)).toEqual(["44.9%", "264,951"]);
    const high = assess({ ...base, concentration: dist(71), capacity: cap }).findings;
    expect(high.find((x) => x.id === "concentration.top10")!.severity).toBe("caution");
  });

  it("honeypot flag becomes a hazard finding", () => {
    const token = {
      address: "C",
      symbol: "X",
      name: "X",
      honeypot: true,
      provenance: { kind: "coingecko", endpoint: "/onchain/networks/solana/tokens/{mint}/info", plan: "keyless-mirror", retrievedAt: 1 } as const,
    };
    const a = assess({ ...base, token, capacity: buildCapacity([healthy(1000, 1)], 25_000, 5) });
    expect(a.findings.find((f) => f.id === "authority.honeypot")).toBeTruthy();
  });

  it("stablecoin peg deviation is sourced, not assumed", () => {
    const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const debtRef: ReferencePrice = { mint: usdc, usdPrice: 0.988, source: "jupiter-price-v3", retrievedAt: 1 };
    const s2 = { ...scenario, debtMint: usdc };
    const f = assess({
      ...base,
      scenario: s2,
      prices: [COLL_REF, debtRef],
      capacity: buildCapacity([healthy(1000, 1)], 25_000, 5),
    });
    const peg = f.findings.find((x) => x.id === "peg.debt")!;
    expect(peg.title).toContain("0.9880");
    expect(peg.severity).toBe("caution");
  });

  it("the peg evidence shows a rounded price, not a raw float", () => {
    const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const debtRef: ReferencePrice = { mint: usdc, usdPrice: 0.9998059550843676, source: "jupiter-price-v3", retrievedAt: 1 };
    const f = assess({
      ...base,
      scenario: { ...scenario, debtMint: usdc },
      prices: [COLL_REF, debtRef],
      capacity: buildCapacity([healthy(1000, 1)], 25_000, 5),
    });
    expect(f.findings.find((x) => x.id === "peg.debt")!.evidence[0].value).toBe("$0.9998");
  });

  it("names one venue and one pool in the singular, and a full pool page as a floor", () => {
    const pool = (reserveUsd: number): PoolSummary => ({
      address: `P${reserveUsd}`,
      dex: "orca",
      baseMint: "C",
      quoteMint: "unknown",
      reserveUsd,
      volumeUsd24h: 0,
      priceUsd: 0.005,
      provenance: { kind: "coingecko", endpoint: "/onchain/networks/solana/tokens/{mint}/pools", plan: "keyless-mirror", retrievedAt: 1 },
    });
    const market = (pools: PoolSummary[], dataGaps: string[] = []) => ({
      pools,
      totalReserveUsd: totalReserveUsd(pools),
      volumeUsd24h: 0,
      volatility: parkinsonVolatility(null),
      dataGaps,
    });
    const capacity = buildCapacity([healthy(1000, 1, 1)], 25_000, 5);
    const one = assess({ ...base, market: market([pool(50_000)]), capacity }).findings;
    expect(one.find((x) => x.id === "capacity.routes")!.title).toMatch(/1 venue$/);
    expect(one.find((x) => x.id === "market.reserve-vs-executable")!.title).toBe("Reserve liquidity $50,000 across 1 pool");

    const many = Array.from({ length: 20 }, (_, i) => pool(10_000 + i));
    const full = assess({ ...base, market: market(many, ["pool-list-truncated-to-first-page"]), capacity }).findings;
    expect(full.find((x) => x.id === "market.reserve-vs-executable")!.title).toMatch(/^Reserve liquidity at least \$[\d,]+, across 20\+ pools$/);
  });
});

describe("ladder defaults", () => {
  it("trims ladder for micro-liquidity with one beyond-cap probe", () => {
    expect(defaultLadder(1000)).toEqual([100, 500, 1000, 5000]);
    expect(defaultLadder(null)).toHaveLength(8);
    expect(defaultLadder(1_000_000)).toEqual([100, 500, 1000, 5000, 10_000, 25_000, 50_000, 100_000]);
    expect(defaultLadder(2)).toEqual([1, 10, 100]);
  });
});
