import { describe, expect, it } from "vitest";
import { parseLadderInput, parseUsdAmount } from "./ladder-input";

describe("parseLadderInput", () => {
  it("parses comma/space separated sizes", () => {
    expect(parseLadderInput("100, 500,1000  5000")).toEqual({ sizes: [100, 500, 1000, 5000], error: null });
  });

  it("supports $ and k suffixes", () => {
    expect(parseLadderInput("$500, 5k, 1.5k").sizes).toEqual([500, 5000, 1500]);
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
