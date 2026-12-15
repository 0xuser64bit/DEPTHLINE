import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Scenario } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  referencePrices: vi.fn(),
  quote: vi.fn(),
}));

vi.mock("@/lib/providers/jupiter", () => ({
  referencePrices: mocks.referencePrices,
  quote: mocks.quote,
  NoRouteError: class NoRouteError extends Error {
    constructor(detail: unknown) {
      super("no executable route");
      this.detail = detail;
    }
    detail: unknown;
  },
}));

import { runLadder, type StreamEvent } from "./ladder";

const COLL = "Cmint1111111111111111111111111111111111111";
const DEBT = "Dmint1111111111111111111111111111111111111";

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    collateralMint: COLL,
    debtMint: DEBT,
    exposureUsd: 5000,
    impactConstraintPct: 5,
    ladderUsd: [1000, 5000],
    slippageBps: 50,
    engines: ["onchain-dex"],
    ...overrides,
  };
}

/** quote returning `shortfallPct` execution cost at the given debt price ($1) */
function quoteResult(outRaw: string) {
  return {
    inAmountRaw: "0",
    outAmountRaw: outRaw,
    priceImpactPct: 0.1,
    legs: [],
    router: null,
    engine: "onchain-dex" as const,
    quoteAt: Date.now(),
    slippageBps: 50,
  };
}

async function collect(s: Scenario) {
  const events: StreamEvent[] = [];
  const capacity = await runLadder(s, { collateralDecimals: 6, debtDecimals: 6 }, (e) => events.push(e));
  return { events, capacity };
}

beforeEach(() => {
  vi.clearAllMocks();
  // collateral $2.00, debt $1.00
  mocks.referencePrices.mockResolvedValue({
    [COLL]: { usdPrice: 2 },
    [DEBT]: { usdPrice: 1 },
  });
});

describe("runLadder guards", () => {
  it("records a failed row (and never calls upstream) when the size rounds to zero raw units", async () => {
    const { capacity } = await collect(scenario({ ladderUsd: [0.0000004] }));
    expect(mocks.quote).not.toHaveBeenCalled();
    expect(capacity.rows).toHaveLength(1);
    expect(capacity.rows[0].status).toBe("failed");
    expect(capacity.rows[0].error).toContain("rounds below one raw");
  });

  it("refines between last pass and first constraint violation", async () => {
    // input for $1000 @ $2 = 500 tokens (500,000,000 raw); out $990 → 1% shortfall (pass)
    // input for $5000 @ $2 = 2500 tokens; out $4,500 → 10% shortfall (cliff)
    mocks.quote.mockImplementation(async ({ amountRaw }: { amountRaw: string }) =>
      quoteResult(amountRaw === "500000000" ? "990000000" : "4500000000"),
    );
    const { capacity } = await collect(scenario());
    const quoteCalls = mocks.quote.mock.calls.length;
    expect(quoteCalls).toBeGreaterThan(2); // 2 ladder + refinement targets
    expect(capacity.rows.length).toBe(quoteCalls);
  });

  it("does not refine when the cliff row is an upstream failure", async () => {
    mocks.quote
      .mockResolvedValueOnce(quoteResult("990000000"))
      .mockRejectedValueOnce(new Error("upstream 502"));
    const { capacity } = await collect(scenario());
    expect(mocks.quote).toHaveBeenCalledTimes(2);
    expect(capacity.rows.map((r) => r.status)).toEqual(["quoted", "failed"]);
  });

  it("quotes sizes ascending, interleaving every enabled lane per size", async () => {
    mocks.quote.mockImplementation(async () => quoteResult("990000000"));
    await collect(scenario({ ladderUsd: [1000, 5000], engines: ["onchain-dex", "aggregated-rfq"] }));
    const firstFour = mocks.quote.mock.calls.slice(0, 4).map(([a]) => `${a.engine}@${a.amountRaw}`);
    expect(firstFour).toEqual([
      "onchain-dex@500000000",
      "aggregated-rfq@500000000",
      "onchain-dex@2500000000",
      "aggregated-rfq@2500000000",
    ]);
  });

  it("uses prefetched prices instead of calling the price adapter again", async () => {
    mocks.quote.mockResolvedValue(quoteResult("990000000"));
    const capacity = await runLadder(
      scenario({ ladderUsd: [1000] }),
      {
        collateralDecimals: 6,
        debtDecimals: 6,
        prices: { [COLL]: { usdPrice: 2, retrievedAt: 1 }, [DEBT]: { usdPrice: 1, retrievedAt: 1 } },
      },
      () => {},
    );
    expect(mocks.referencePrices).not.toHaveBeenCalled();
    expect(capacity.rows).toHaveLength(1);
  });

  it("fails with no_reference_price when the prefetch failed", async () => {
    await expect(
      runLadder(scenario(), { collateralDecimals: 6, debtDecimals: 6, prices: null }, () => {}),
    ).rejects.toMatchObject({ code: "no_reference_price" });
  });

  it("records a failed row instead of killing the run when USD→raw overflows", async () => {
    // $1M at $1e-10/token needs 1e16 tokens — beyond integer-safe conversion.
    mocks.referencePrices.mockResolvedValue({ [COLL]: { usdPrice: 1e-10 }, [DEBT]: { usdPrice: 1 } });
    const { capacity } = await collect(scenario({ ladderUsd: [1_000_000] }));
    expect(mocks.quote).not.toHaveBeenCalled();
    expect(capacity.rows).toHaveLength(1);
    expect(capacity.rows[0].status).toBe("failed");
    expect(capacity.rows[0].error).toContain("unsupported number");
  });

  it("does not stop the ladder after three sizes that can't be expressed locally", async () => {
    mocks.quote.mockResolvedValue(quoteResult("1980000000"));
    const { capacity } = await collect(
      scenario({ ladderUsd: [0.0000001, 0.0000002, 0.0000003, 1000] }),
    );
    // the three sub-unit rungs fail locally; the real rung still gets quoted
    expect(capacity.rows).toHaveLength(4);
    expect(capacity.rows.slice(0, 3).every((r) => r.status === "failed")).toBe(true);
    expect(capacity.rows[3].status).toBe("quoted");
    expect(mocks.quote).toHaveBeenCalledTimes(1);
  });

  it("stops after three consecutive upstream failures", async () => {
    mocks.quote.mockRejectedValue(new Error("upstream 502"));
    const { capacity } = await collect(scenario({ ladderUsd: [1000, 2000, 3000, 4000] }));
    expect(mocks.quote).toHaveBeenCalledTimes(3);
    expect(capacity.rows).toHaveLength(3);
    expect(capacity.rows.every((r) => r.status === "failed")).toBe(true);
  });
});
