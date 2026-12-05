import { describe, expect, it } from "vitest";
import { parseLadderInput } from "./ladder-input";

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
