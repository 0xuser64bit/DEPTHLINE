import { describe, expect, it } from "vitest";
import type { QuoteRow, Scenario } from "@/lib/types";
import { soundingsReadout } from "./verdict";

const scenario: Scenario = {
  collateralMint: "C",
  debtMint: "D",
  exposureUsd: 5000,
  impactConstraintPct: 5,
  ladderUsd: [100, 1000, 5000],
  slippageBps: 50,
  engines: ["onchain-dex"],
};
const row = (sizeUsd: number, status: QuoteRow["status"] = "quoted"): QuoteRow => ({
  engine: "onchain-dex",
  sizeUsd,
  status,
  quoteAt: 1,
});

describe("soundingsReadout", () => {
  it("counts every rung the run set out to sound", () => {
    expect(soundingsReadout([row(100), row(1000), row(5000)], scenario)).toEqual({
      value: "3 of 3",
      note: "Every quote landed.",
      complete: true,
    });
  });

  it("does not read as complete when the run ended early", () => {
    expect(soundingsReadout([row(100)], scenario)).toEqual({
      value: "1 of 3",
      note: "2 never sounded: the run ended early.",
      complete: false,
    });
  });

  it("separates failed quotes from rungs never sounded, and counts refinement rungs", () => {
    expect(soundingsReadout([row(100), row(1000, "failed"), row(1500)], scenario)).toEqual({
      value: "2 of 4",
      note: "1 returned no quote; 1 never sounded.",
      complete: false,
    });
  });
});
