import { describe, expect, it } from "vitest";
import { describeSpec, sourceDetail } from "./tag";

describe("describeSpec", () => {
  it("names the rule and the method section instead of the internal file", () => {
    expect(describeSpec("CALCULATIONS.md §5 parkinson-volatility")).toBe(
      "Parkinson volatility, under market structure in the method",
    );
    expect(describeSpec("CALCULATIONS.md §5 pool-set dedupe")).toBe("pools counted once, under market structure in the method");
  });

  it("falls back to the section alone, or to the spec as stored", () => {
    expect(describeSpec("CALCULATIONS.md §3")).toBe("quote semantics, as set out in the method");
    expect(describeSpec("CALCULATIONS.md §7 some-new-rule")).toBe("some new rule, under section 7 in the method");
    expect(describeSpec("hand-entered")).toBe("hand-entered");
  });

  it("reads as one sentence in a source line", () => {
    expect(sourceDetail({ kind: "derived", spec: "CALCULATIONS.md §3" })).toBe(
      "Calculated by Depthline: quote semantics, as set out in the method",
    );
  });
});
