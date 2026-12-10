import { afterEach, describe, expect, it, vi } from "vitest";
import type { PoolSummary } from "@/lib/types";
import { RateLimitError } from "@/lib/rate";

const pool: PoolSummary = {
  address: "pool1",
  dex: "meteora",
  baseMint: "m",
  quoteMint: "unknown",
  reserveUsd: 1_000_000,
  volumeUsd24h: 10_000,
  priceUsd: 1,
  provenance: { kind: "coingecko", endpoint: "/pools", plan: "keyless-mirror", retrievedAt: 1 },
};

const providers = vi.hoisted(() => ({ tokenPools: vi.fn(), poolOhlcv: vi.fn() }));
vi.mock("@/lib/providers/coingecko", () => providers);

afterEach(() => vi.clearAllMocks());

describe("fetchMarketQuality", () => {
  it("a failed OHLCV read is a gap of its own, not too little history", async () => {
    providers.tokenPools.mockResolvedValue([pool]);
    providers.poolOhlcv.mockRejectedValue(new RateLimitError("coingecko-mirror", 30_000));
    const { fetchMarketQuality } = await import("./market-data");
    const m = await fetchMarketQuality("m");
    expect(m.pools).toHaveLength(1);
    expect(m.dataGaps).toContain("ohlcv-unavailable");
    expect(m.volatility.annualizedParkinson).toBeNull();
    expect(m.volatility.provenance).toEqual({ kind: "unavailable", reason: "the OHLCV read was rate-limited" });
  });

  it("thin history stays thin history", async () => {
    providers.tokenPools.mockResolvedValue([pool]);
    providers.poolOhlcv.mockResolvedValue([{ t: 1, o: 1, h: 1.1, l: 0.9, c: 1, v: 1 }]);
    const { fetchMarketQuality } = await import("./market-data");
    const m = await fetchMarketQuality("m");
    expect(m.dataGaps).not.toContain("ohlcv-unavailable");
    expect(m.volatility.provenance).toMatchObject({ kind: "unavailable", reason: expect.stringContaining("insufficient history") });
  });
});
