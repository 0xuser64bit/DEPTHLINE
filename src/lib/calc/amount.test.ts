import { describe, expect, it } from "vitest";
import { formatCents, formatNumber, formatPct, formatPctFixed, formatUsd, humanAmount, rawAmount } from "./amount";
import { rawForUsd, usdValueOf } from "./price";

describe("rawAmount (USD → raw bigint via decimal strings)", () => {
  it("converts integer USD with 6 decimals", () => {
    expect(rawAmount(100, 6)).toBe(100_000_000n);
  });

  it("converts fractional USD with 6 decimals", () => {
    expect(rawAmount(12345.67, 6)).toBe(12_345_670_000n);
  });

  it("handles 9-decimal tokens without float error", () => {
    // float math: 1000 / 0.005049 * 1e9 would lose precision — string math must not
    expect(rawAmount("0.000001", 9)).toBe(1_000n);
    expect(rawAmount(0.1, 9)).toBe(100_000_000n);
  });

  it("rounds to nearest raw unit", () => {
    expect(rawAmount("0.0000015", 6)).toBe(2n); // 1.5 raw → 2
    expect(rawAmount("0.0000025", 6)).toBe(3n); // 2.5 raw → 3
    expect(rawAmount("0.0000024", 6)).toBe(2n);
  });

  it("rejects garbage", () => {
    expect(() => rawAmount("abc", 6)).toThrow();
    expect(() => rawAmount(-1, 6)).toThrow();
    expect(() => rawAmount(Number.NaN, 6)).toThrow();
  });

  it("handles large sizes (1B USD)", () => {
    expect(rawAmount(1_000_000_000, 6)).toBe(1_000_000_000_000_000n);
  });
});

describe("humanAmount (raw → display)", () => {
  it("normalizes 6-decimal raw", () => {
    expect(humanAmount(1_500_000n, 6)).toBe(1.5);
  });

  it("normalizes 0-decimal raw", () => {
    expect(humanAmount(42n, 0)).toBe(42);
  });

  it("round-trips within one raw unit", () => {
    for (const [usd, dec] of [
      [123.456, 6],
      [0.5, 9],
      [1000000.01, 6],
    ] as const) {
      const raw = rawAmount(usd, dec);
      expect(Math.abs(humanAmount(raw, dec) - usd)).toBeLessThan(10 ** -dec);
    }
  });
});

describe("price sizing regressions", () => {
  it("tiny human amounts do not detonate into exponent-notation integers", () => {
    // $0.0000004 at $2/token, 6 decimals = 2e-7 tokens = 0.2 raw → 0
    expect(rawForUsd(0.0000004, 2, 6)).toBe(0n);
    // 1e-7-token scale at 9 decimals: $0.02 at $200,000/token = 1e-7 tokens = 100 raw
    expect(rawForUsd(0.02, 200_000, 9)).toBe(100n);
  });

  it("0-decimal tokens value correctly (no 0.42-for-42 slicing bug)", () => {
    expect(usdValueOf(42n, 3, 0)).toBe(126);
    expect(humanAmount(42n, 0)).toBe(42);
  });
});

describe("formatters", () => {
  it("formatUsd carries the symbol; formatNumber does not", () => {
    expect(formatUsd(50000)).toBe("$50,000");
    expect(formatUsd(null)).toBe("—");
    expect(formatNumber(50000)).toBe("50,000");
    expect(formatNumber(null)).toBe("—");
  });
  it("formatPct keeps sign", () => {
    expect(formatPct(-0.387)).toBe("-0.39%");
    expect(formatPct(null)).toBe("—");
  });
});

describe("formatCents", () => {
  it("rounds to the cent and puts the sign before the symbol", () => {
    expect(formatCents(1363.1749)).toBe("$1,363.17");
    expect(formatCents(-0.18346976)).toBe("\u2212$0.18");
    expect(formatCents(100)).toBe("$100.00");
    expect(formatCents(Number.NaN)).toBe("\u2014");
  });
});

describe("formatPctFixed", () => {
  it("keeps trailing zeros so a column aligns", () => {
    expect(formatPctFixed(1)).toBe("1.00%");
    expect(formatPctFixed(7.2)).toBe("7.20%");
    expect(formatPctFixed(14.853)).toBe("14.85%");
  });
  it("uses a true minus, and never shows a negative zero", () => {
    expect(formatPctFixed(-0.04)).toBe("−0.04%");
    expect(formatPctFixed(-0.001)).toBe("0.00%");
  });
  it("is a dash when there is no number", () => {
    expect(formatPctFixed(null)).toBe("—");
    expect(formatPctFixed(Number.NaN)).toBe("—");
  });
});
