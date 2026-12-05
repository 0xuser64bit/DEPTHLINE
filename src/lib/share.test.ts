import { describe, it, expect } from "vitest";
import { parseScenarioParams, scenarioToSearchParams } from "./share";
import type { Scenario } from "./types";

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

  it("ignores unknown lane tokens", () => {
    const s = parseScenarioParams(new URLSearchParams("exposure=1000&lanes=bogus"), BASE)!;
    expect(s.engines).toEqual(BASE.engines);
  });
});
