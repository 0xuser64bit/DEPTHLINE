import { NextRequest } from "next/server";
import { SolanaAddress } from "@/lib/schemas";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { fetchConcentration } from "@/lib/analysis/concentration";
import { log } from "@/lib/log";

/**
 * Account-level holder concentration: CoinGecko top holders (wallet_tag) →
 * onchain accounts. CoinGecko's distribution share comes with /api/market,
 * which reads that token info anyway.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) return errorResponse("invalid_address", "Not a valid Solana address.", 400);

  try {
    const { concentration, note } = await fetchConcentration(address, { distribution: false });
    return okResponse({ concentration, note });
  } catch (err) {
    log.warn("holders route failed", { address, error: err instanceof Error ? err.message : String(err) });
    return okResponse({ concentration: null, note: err instanceof Error ? err.message : "Holder data unavailable." });
  }
}
