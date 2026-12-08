import { describe, expect, it } from "vitest";
import { csvCell, ladderCsv } from "./export";
import type { AnalysisReport, QuoteRow } from "./types";

describe("CSV export", () => {
  it("neutralizes spreadsheet formulas in text, but keeps numbers numeric", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it("writes the documented header and one row per quote", () => {
    const row: QuoteRow = {
      sizeUsd: 1000,
      engine: "onchain-dex",
      status: "quoted",
      inputRaw: "1",
      quoteAt: Date.UTC(2026, 0, 2),
      shortfallPct: 1.5,
      legs: [{ label: "Orca, Whirlpool", percent: 100 }],
      router: "=cmd",
    };
    const report = {
      scenario: { impactConstraintPct: 5 },
      capacity: { rows: [row] },
    } as unknown as AnalysisReport;

    const [header, first] = ladderCsv(report).split("\n");
    expect(header.split(",")).toContain("sale_size_usd");
    expect(header.split(",")).toContain("within_constraint");
    expect(first).toContain("1000,onchain-dex,quoted");
    expect(first).toContain('"Orca, Whirlpool 100%"');
    expect(first).toContain("'=cmd");
    expect(first.endsWith("true")).toBe(true);
  });
});
