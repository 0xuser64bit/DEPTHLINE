import { describe, it, expect } from "vitest";
import { decodeReportFragment, encodeReportFragment, parseScenarioParams, scenarioToSearchParams } from "./share";
import type { AnalysisReport, Scenario } from "./types";

const BASE: Scenario = {
  collateralMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  debtMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  exposureUsd: 50_000,
  impactConstraintPct: 5,
  ladderUsd: [1000, 5000, 20_000],
  slippageBps: 50,
  engines: ["onchain-dex"],
};

describe("scenario query sync", () => {
  it("never takes a debt asset equal to the collateral from the URL", () => {
    const usdc = { ...BASE, collateralMint: BASE.debtMint, debtMint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" };
    const parsed = parseScenarioParams(new URLSearchParams(`exposure=1000&debt=${BASE.debtMint}`), usdc);
    expect(parsed?.debtMint).toBe(usdc.debtMint);
  });

  it("round-trips a scenario through search params", () => {
    const round = parseScenarioParams(scenarioToSearchParams(BASE), BASE);
    expect(round).toEqual(BASE);
  });

  it("returns null when no scenario params are present", () => {
    expect(parseScenarioParams(new URLSearchParams(""), BASE)).toBeNull();
  });

  it("clamps out-of-range numbers to the base value", () => {
    const p = new URLSearchParams("exposure=-5&constraint=500&slippage=99999");
    const s = parseScenarioParams(p, BASE)!;
    expect(s.exposureUsd).toBe(BASE.exposureUsd);
    expect(s.impactConstraintPct).toBe(BASE.impactConstraintPct);
    expect(s.slippageBps).toBe(BASE.slippageBps);
  });

  it("drops an invalid ladder and keeps the base ladder", () => {
    const s = parseScenarioParams(new URLSearchParams("ladder=abc,,0"), BASE)!;
    expect(s.ladderUsd).toEqual(BASE.ladderUsd);
  });

  it("accepts a valid ladder and lane set", () => {
    const s = parseScenarioParams(new URLSearchParams("exposure=1000&ladder=100,200&lanes=onchain-dex,aggregated-rfq"), BASE)!;
    expect(s.ladderUsd).toEqual([100, 200]);
    expect(s.engines).toEqual(["onchain-dex", "aggregated-rfq"]);
  });

  it("orders a URL's ladder smallest first and keeps the onchain lane primary", () => {
    const s = parseScenarioParams(new URLSearchParams("ladder=5000,100,1000&lanes=aggregated-rfq,onchain-dex"), BASE)!;
    expect(s.ladderUsd).toEqual([100, 1000, 5000]);
    expect(s.engines).toEqual(["onchain-dex", "aggregated-rfq"]);
  });

  it("keeps only sizes the server accepts, once each", () => {
    const s = parseScenarioParams(new URLSearchParams("ladder=1000,2000000000,1000,5000"), BASE)!;
    expect(s.ladderUsd).toEqual([1000, 5000]);
    const none = parseScenarioParams(new URLSearchParams("ladder=2000000000"), BASE)!;
    expect(none.ladderUsd).toEqual(BASE.ladderUsd);
  });

  it("reads each lane once", () => {
    const s = parseScenarioParams(new URLSearchParams("lanes=onchain-dex,onchain-dex"), BASE)!;
    expect(s.engines).toEqual(["onchain-dex"]);
  });

  it("stores the exposure in whole dollars, as the sentence shows it", () => {
    expect(parseScenarioParams(new URLSearchParams("exposure=1234.56"), BASE)!.exposureUsd).toBe(1235);
  });

  it("reads a URL that carries only the limit", () => {
    const s = parseScenarioParams(new URLSearchParams("constraint=2"), BASE)!;
    expect(s).toEqual({ ...BASE, impactConstraintPct: 2 });
  });

  it("ignores unknown lane tokens", () => {
    const s = parseScenarioParams(new URLSearchParams("exposure=1000&lanes=bogus"), BASE)!;
    expect(s.engines).toEqual(BASE.engines);
  });

  it("accepts a supported debt asset from the URL", () => {
    const usdt = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
    const s = parseScenarioParams(new URLSearchParams(`exposure=1000&debt=${usdt}`), BASE)!;
    expect(s.debtMint).toBe(usdt);
  });

  it("falls back to the base debt asset when the URL names an unsupported mint", () => {
    // A syntactically valid mint that is not one of the form's debt assets —
    // keeping it would make the select show a different asset than the one the
    // scenario runs against (and an invalid string would 400 the ladder).
    const s = parseScenarioParams(new URLSearchParams("exposure=1000&debt=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"), BASE)!;
    expect(s.debtMint).toBe(BASE.debtMint);
    const bad = parseScenarioParams(new URLSearchParams("exposure=1000&debt=notanaddress"), BASE)!;
    expect(bad.debtMint).toBe(BASE.debtMint);
  });
});

const REPORT: AnalysisReport = {
  version: "1",
  createdAt: 1,
  scenario: BASE,
  identity: {
    mint: {
      address: BASE.collateralMint,
      exists: true,
      program: "spl-token",
      decimals: 6,
      supplyRaw: "1000000",
      mintAuthority: null,
      freezeAuthority: null,
      isInitialized: true,
      provenance: { kind: "onchain", source: "public-rpc", retrievedAt: 1 },
    },
    token: null,
  },
  referencePrices: [
    {
      mint: BASE.collateralMint,
      usdPrice: 2,
      source: "jupiter-price-v3",
      retrievedAt: 1,
      plan: "keyless",
      decimals: 6,
    },
    { mint: BASE.debtMint, usdPrice: 1, source: "jupiter-price-v3", retrievedAt: 1, plan: "keyless", decimals: 6 },
  ],
  marketQuality: null,
  concentration: null,
  capacity: { rows: [], maxObservedPassingUsd: null, cliffIndex: null, uncoveredUsd: null, boundNote: null },
  findings: [],
  verdict: "insufficient_data",
  dataCompleteness: { present: [], missing: [] },
};

describe("report fragments", () => {
  it("round-trips a structurally valid report", async () => {
    const fragment = await encodeReportFragment(REPORT);
    expect(fragment).not.toBeNull();
    await expect(decodeReportFragment(fragment!)).resolves.toEqual(REPORT);
  });

  it("rejects a compressed payload that is not a complete report", async () => {
    const malformed = { version: "1", scenario: BASE, capacity: { rows: [] } } as unknown as AnalysisReport;
    const fragment = await encodeReportFragment(malformed);
    expect(fragment).not.toBeNull();
    await expect(decodeReportFragment(fragment!)).resolves.toBeNull();
  });
});
