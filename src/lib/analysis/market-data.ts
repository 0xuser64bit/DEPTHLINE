/**
 * Market-structure assembly shared by /api/market and server-side report
 * assembly: deduped pools, reserve/volume totals, Parkinson volatility
 * from the most liquid pool's daily OHLCV. Reserve liquidity (pool TVL)
 * is never presented as executable liquidity.
 */
import { tokenPools, poolOhlcv } from "@/lib/providers/coingecko";
import { dedupePools, parkinsonVolatility, totalReserveUsd } from "@/lib/calc/market";
import type { MarketQuality } from "@/lib/types";

/** Pools endpoint page size — a full page means the list may be truncated. */
const POOLS_PAGE_SIZE = 20;

export async function fetchMarketQuality(mint: string, wantOhlcv = true): Promise<MarketQuality> {
  const poolsRaw = await tokenPools(mint);
  const dataGaps: string[] = [];
  if (!poolsRaw) dataGaps.push("pool-discovery-unavailable");
  else if (poolsRaw.length >= POOLS_PAGE_SIZE) dataGaps.push("pool-list-truncated-to-first-page");

  const pools = poolsRaw ? dedupePools(poolsRaw) : [];
  const totalReserve = poolsRaw ? totalReserveUsd(poolsRaw) : 0;

  let volatility = parkinsonVolatility(null, 30);
  if (wantOhlcv && pools.length > 0) {
    const candles = await poolOhlcv(pools[0].address, "day", "1").catch(() => null);
    volatility = parkinsonVolatility(candles, 30);
  } else if (wantOhlcv) {
    dataGaps.push("no-pool-for-ohlcv");
  }

  return {
    pools,
    totalReserveUsd: totalReserve,
    volumeUsd24h: pools.reduce((a, p) => a + (p.volumeUsd24h || 0), 0),
    volatility,
    dataGaps,
  };
}
