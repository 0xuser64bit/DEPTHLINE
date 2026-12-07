import { afterEach, describe, expect, it, vi } from "vitest";
import { loadReport, saveReport } from "./reportStore";
import type { AnalysisReport } from "./types";

function report(label: string): AnalysisReport {
  return { version: "1", createdAt: 1, scenario: { collateralMint: label } } as unknown as AnalysisReport;
}

describe("reportStore", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not overwrite reports when Math.random and the clock are unhelpful", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);

    const first = saveReport(report("first"));
    const second = saveReport(report("second"));

    expect(second).not.toBe(first);
    expect(loadReport(first)?.scenario.collateralMint).toBe("first");
    expect(loadReport(second)?.scenario.collateralMint).toBe("second");
  });
});
