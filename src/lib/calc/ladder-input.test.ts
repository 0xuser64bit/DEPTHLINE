import { describe, expect, it } from "vitest";
import { ladderToExposure, parseLadderInput, parseUsdAmount } from "./ladder-input";

describe("parseLadderInput", () => {
  it("parses comma/space separated sizes", () => {
    expect(parseLadderInput("100, 500,1000  5000")).toEqual({ sizes: [100, 500, 1000, 5000], error: null });
  });

  it("supports $ and k suffixes, and orders sizes smallest first", () => {
    expect(parseLadderInput("$500, 5k, 1.5k").sizes).toEqual([500, 1500, 5000]);
  });

  it("dedupes repeated sizes", () => {
    expect(parseLadderInput("100, 100, 200").sizes).toEqual([100, 200]);
  });

  it("rejects garbage with a specific error instead of silently dropping", () => {
    const r = parseLadderInput("100, abc, 200");
    expect(r.sizes).toBeNull();
    expect(r.error).toContain("abc");
  });

  it("rejects empty input", () => {
    expect(parseLadderInput("  , ").sizes).toBeNull();
    expect(parseLadderInput("").error).toContain("at least one");
  });

  it("rejects zero, negative and absurd sizes", () => {
    expect(parseLadderInput("0").sizes).toBeNull();
    expect(parseLadderInput("-5").sizes).toBeNull();
    expect(parseLadderInput("2000000000").sizes).toBeNull();
  });

  it("caps at 12 sizes with an actionable error", () => {
    const r = parseLadderInput(Array.from({ length: 13 }, (_, i) => String((i + 1) * 100)).join(","));
    expect(r.sizes).toBeNull();
    expect(r.error).toContain("12");
  });
});

describe("parseUsdAmount", () => {
  it("reads plain, grouped and suffixed amounts", () => {
    expect(parseUsdAmount("50000")).toBe(50_000);
    expect(parseUsdAmount("$50,000")).toBe(50_000);
    expect(parseUsdAmount(" 50k ")).toBe(50_000);
    expect(parseUsdAmount("1.5M")).toBe(1_500_000);
    expect(parseUsdAmount("0.5")).toBe(0.5);
  });
  it("rejects anything that is not one amount", () => {
    expect(parseUsdAmount("")).toBeNull();
    expect(parseUsdAmount("abc")).toBeNull();
    expect(parseUsdAmount("5 0")).toBeNull();
    expect(parseUsdAmount("-5")).toBeNull();
    expect(parseUsdAmount("5b")).toBeNull();
  });
});

describe("ladderToExposure", () => {
  it("ends the ladder at the exposure", () => {
    expect(ladderToExposure([100, 1000, 100_000], 250_000)).toEqual([100, 1000, 100_000, 250_000]);
  });
  it("drops sizes above the exposure and duplicates", () => {
    expect(ladderToExposure([1000, 50_000, 100_000], 50_000)).toEqual([1000, 50_000]);
  });
  it("keeps the largest twelve", () => {
    const ladder = Array.from({ length: 12 }, (_, i) => (i + 1) * 1000);
    const out = ladderToExposure(ladder, 1_000_000);
    expect(out).toHaveLength(12);
    expect(out[0]).toBe(2000);
    expect(out[11]).toBe(1_000_000);
  });
});
