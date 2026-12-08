import { NextRequest } from "next/server";
import { z } from "zod";
import { SolanaAddress } from "@/lib/schemas";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { fetchMarketQuality } from "@/lib/analysis/market-data";
import { coingeckoConcentration } from "@/lib/analysis/concentration";
import { coingeckoTier } from "@/lib/providers/coingecko";
import { log } from "@/lib/log";

const Query = z.object({
  ohlcv: z.string().optional(),
  holders: z.string().optional(),
});

export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) return errorResponse("invalid_address", "Not a valid Solana address.", 400);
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
      concentrationNote: wantHolders && !cgConcentration ? holderGapNote() : null,
    });
  } catch (err) {
    log.error("market route failed", { address, error: err instanceof Error ? err.message : String(err) });
    return errorResponse("upstream_unavailable", "Market data unavailable.", 502, String(err instanceof Error ? err.message : err));
  }
}

/** Why CoinGecko holders are absent — plan or token, stated precisely. */
function holderGapNote(): string {
  return coingeckoTier() === "keyless"
    ? "CoinGecko holder data needs an Analyst key; the onchain fallback runs separately."
    : "CoinGecko returned no holder data for this token; the onchain fallback runs separately.";
}
