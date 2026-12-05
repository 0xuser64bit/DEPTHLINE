import { NextRequest } from "next/server";
import { z } from "zod";
import { SolanaAddress } from "@/lib/schemas";
import { tokenPools, poolOhlcv, topHolders, coingeckoTier } from "@/lib/providers/coingecko";
import { dedupePools, parkinsonVolatility, totalReserveUsd } from "@/lib/calc/market";
import { guard, errorResponse, okResponse } from "@/lib/api";
import type { Concentration, MarketQuality, Provenance } from "@/lib/types";


const Query = z.object({
  ohlcv: z.string().optional(),
  holders: z.string().optional(),
});

export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) return errorResponse("invalid_address", "not a valid Solana address", 400);
  const q = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));

  try {
    const poolsRaw = await tokenPools(address);
    const dataGaps: string[] = [];
    if (!poolsRaw) dataGaps.push("pool-discovery-unavailable");

    const pools = poolsRaw ? dedupePools(poolsRaw) : [];
    const totalReserve = poolsRaw ? totalReserveUsd(poolsRaw) : 0;

    // volatility from the most liquid pool
    let volatility = parkinsonVolatility(null, 30);
    if (q.success && q.data.ohlcv === "1" && pools.length > 0) {
      const candles = await poolOhlcv(pools[0].address, "day", "1").catch(() => null);
      volatility = parkinsonVolatility(candles, 30);
    } else if (q.success && q.data.ohlcv === "1") {
      volatility = parkinsonVolatility(null, 30);
      dataGaps.push("no-pool-for-ohlcv");
    }

    const market: MarketQuality = {
      pools,
      totalReserveUsd: totalReserve,
      volumeUsd24h: pools.reduce((a, p) => a + (p.volumeUsd24h || 0), 0),
      volatility,
      dataGaps,
    };

    let concentration: Concentration | null = null;
    let concentrationNote: string | null = null;
    if (q.success && q.data.holders === "1") {
      const cg = await topHolders(address).catch(() => null);
      if (cg && cg.length > 0) {
        const tier = coingeckoTier();
        const provenance: Provenance = {
          kind: "coingecko",
          endpoint: "/onchain/networks/solana/tokens/{mint}/top_holders",
          plan: tier === "analyst" ? "analyst" : tier === "demo" ? "demo" : "keyless-mirror",
          retrievedAt: Date.now(),
        };
        concentration = {
          accounts: cg,
          top5SharePct: cg.slice(0, 5).reduce((a, h) => a + h.sharePct, 0),
          top10SharePct: cg.slice(0, 10).reduce((a, h) => a + h.sharePct, 0),
          basis: "coingecko-holders",
          provenance,
        };
      } else {
        concentrationNote = "CoinGecko top_holders requires an Analyst key (401 on demo/keyless)";
      }
    }

    return okResponse({ market, concentration, concentrationNote });
  } catch (err) {
    return errorResponse("upstream_unavailable", "market data unavailable", 502, String(err instanceof Error ? err.message : err));
  }
}
