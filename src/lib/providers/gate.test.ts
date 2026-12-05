import { describe, expect, it } from "vitest";
import { Gate, backoffDelay } from "./gate";

describe("Gate spacing", () => {
  it("spaces concurrent call starts by at least minSpacingMs (no burst-through)", async () => {
    const gate = new Gate(60);
    const starts: number[] = [];
    const t0 = Date.now();
    await Promise.all(
      [0, 1, 2, 3].map(() =>
        gate.run(async () => {
          starts.push(Date.now() - t0);
        }),
      ),
    );
    expect(starts).toHaveLength(4);
    for (let i = 1; i < starts.length; i++) {
      expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(55);
    }
    expect(starts[3]).toBeGreaterThanOrEqual(170);
  });

  it("first call after idle does not wait", async () => {
    const gate = new Gate(10_000);
    const t0 = Date.now();
    await gate.run(async () => undefined);
    expect(Date.now() - t0).toBeLessThan(50);
  });
});

describe("backoffDelay", () => {
  it("caps upstream Retry-After hints at 30s", () => {
    expect(backoffDelay(0, 600_000)).toBeLessThanOrEqual(30_500);
    expect(backoffDelay(0, 2_000)).toBeGreaterThanOrEqual(2_000);
  });

  it("grows exponentially without a hint", () => {
    expect(backoffDelay(0)).toBeLessThan(backoffDelay(3));
  });
});
