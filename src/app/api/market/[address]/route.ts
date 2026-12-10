import { NextRequest } from "next/server";
import { z } from "zod";
import { SolanaAddress } from "@/lib/schemas";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { fetchMarketQuality } from "@/lib/analysis/market-data";
import { coingeckoConcentration, distributionConcentration } from "@/lib/analysis/concentration";
import { tokenInfo } from "@/lib/providers/coingecko";
import { RateLimitError } from "@/lib/rate";
import { log } from "@/lib/log";

const Query = z.object({
  ohlcv: z.string().optional(),
  holders: z.string().optional(),
});

/**
 * Market structure, plus everything else CoinGecko knows about the token:
 * its info read (honeypot flag, GT score, holder distribution) belongs here
 * rather than on the identity path, so the asset header never waits behind
 * the keyless mirror's pacing and the info is fetched once per page.
 */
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
    // Pools first: they are what the dossier draws, and OHLCV needs the
    // deepest pool's address. Info and Analyst holders are independent —
    // started now, awaited after.
    const marketPromise = fetchMarketQuality(address, wantOhlcv);
    // undefined: the read failed (keyless rate limit, outage); null: none
    const infoPromise = tokenInfo(address).catch(() => undefined);
    const holdersPromise = wantHolders ? coingeckoConcentration(address) : Promise.resolve(null);
    const [market, info, cgHolders] = await Promise.all([marketPromise, infoPromise, holdersPromise]);
    const concentration = wantHolders ? (cgHolders ?? distributionConcentration(info ?? null)) : null;

    return okResponse({
      market,
      token: info
        ? { honeypot: info.honeypot, gtScore: info.gtScore, coingeckoId: info.coingeckoId, provenance: info.provenance }
        : null,
      concentration,
      concentrationNote:
        wantHolders && !concentration
          ? info === undefined
            ? "CoinGecko’s holder data couldn’t be read just now (its keyless service may be rate-limited). Retry shortly."
            : "CoinGecko reported no holder data for this token."
          : null,
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      // The keyless mirror's per-minute budget is spent and nothing recent
      // is cached. Say when to come back; the page retries on its own.
      const retryAfterS = Math.max(1, Math.ceil(err.retryAfterMs / 1000));
      log.warn("market route rate-limited", { address, retryAfterS });
      return errorResponse(
        "rate_limited",
        "CoinGecko’s free market data allows 10 reads a minute, and they’re spent.",
        503,
        undefined,
        { retryAfterS: String(retryAfterS) },
        { "retry-after": String(retryAfterS) },
      );
    }
    log.error("market route failed", { address, error: err instanceof Error ? err.message : String(err) });
    return errorResponse("upstream_unavailable", "Market data unavailable.", 502, String(err instanceof Error ? err.message : err));
  }
}
