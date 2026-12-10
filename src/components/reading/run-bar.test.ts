import { describe, expect, it } from "vitest";
import type { QuoteRow, Scenario } from "@/lib/types";
import { soundingPlan } from "./run-bar";

const scenario: Scenario = {
  collateralMint: "C",
  debtMint: "D",
  exposureUsd: 5000,
  impactConstraintPct: 3,
  ladderUsd: [100, 1000, 5000],
  slippageBps: 50,
  engines: ["onchain-dex", "aggregated-rfq"],
};

const row = (engine: QuoteRow["engine"], sizeUsd: number): QuoteRow => ({ engine, sizeUsd, status: "quoted", quoteAt: 1 });

describe("soundingPlan", () => {
  it("orders rungs the way the server sounds them: by size, then lane", () => {
    expect(soundingPlan(scenario, []).map((p) => `${p.size}:${p.engine}`)).toEqual([
      "100:onchain-dex",
      "100:aggregated-rfq",
      "1000:onchain-dex",
      "1000:aggregated-rfq",
      "5000:onchain-dex",
      "5000:aggregated-rfq",
    ]);
  });

  it("adds refinement rungs only on the lane that sounded them", () => {
    const rows = [
      ...scenario.ladderUsd.flatMap((s) => [row("onchain-dex", s), row("aggregated-rfq", s)]),
      row("onchain-dex", 1500),
      row("onchain-dex", 2240),
    ];
    const plan = soundingPlan(scenario, rows);
    // 6 configured + 2 refinement rungs: the run can finish "8 of 8"
    expect(plan).toHaveLength(rows.length);
    expect(plan.filter((p) => p.size === 1500)).toEqual([{ engine: "onchain-dex", size: 1500 }]);
    expect(plan.map((p) => p.size)).toEqual([100, 100, 1000, 1000, 1500, 2240, 5000, 5000]);
  });
});
