import { NextRequest } from "next/server";
import { z } from "zod";
import { SolanaAddress } from "@/lib/schemas";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { fetchMarketQuality } from "@/lib/analysis/market-data";
import { coingeckoConcentration } from "@/lib/analysis/concentration";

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
  const wantOhlcv = q.success && q.data.ohlcv === "1";
  const wantHolders = q.success && q.data.holders === "1";

  try {
    // Holders (CG) is independent of pools/OHLCV — start it now, await later
    // (previously pools → OHLCV → holders ran fully serially through the gate).
    const holdersPromise = wantHolders ? coingeckoConcentration(address) : Promise.resolve(null);
    const market = await fetchMarketQuality(address, wantOhlcv);
    const cgConcentration = await holdersPromise;

    return okResponse({
      market,
      concentration: cgConcentration,
      concentrationNote:
        wantHolders && !cgConcentration
          ? "CoinGecko top_holders unavailable here (requires an Analyst key) — onchain fallback runs separately"
          : null,
    });
  } catch (err) {
    return errorResponse("upstream_unavailable", "market data unavailable", 502, String(err instanceof Error ? err.message : err));
  }
}
