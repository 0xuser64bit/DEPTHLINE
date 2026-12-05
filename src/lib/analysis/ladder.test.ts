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
});
