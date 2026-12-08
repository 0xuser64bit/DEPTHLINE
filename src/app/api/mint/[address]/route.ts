import { NextRequest } from "next/server";
import { SolanaAddress } from "@/lib/schemas";
import { verifyMint } from "@/lib/providers/solana";
import { referencePrices } from "@/lib/providers/jupiter";
import { fetchTokenIdentity } from "@/lib/analysis/identity";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { jupiterPlanLabel } from "@/lib/env";
import { log } from "@/lib/log";

export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) {
    return errorResponse("invalid_address", "Not a valid Solana address (base58, 32 bytes).", 400);
  }

  try {
    // Identity and price do not depend on onchain verification: start all
    // three together. (The page loads market data in parallel anyway, so a
    // nonexistent mint already costs provider reads there.)
    const [mint, token, prices] = await Promise.all([
      verifyMint(address),
      fetchTokenIdentity(address).catch(() => null),
      referencePrices([address]).catch(() => ({}) as Record<string, { usdPrice: number; retrievedAt?: number }>),
    ]);
    if (!mint) {
      return errorResponse("not_found", "No mint account exists at this address.", 404);
    }
    const price = prices[address];
    return okResponse({
      mint,
      token,
      referencePrice: price
        ? {
            mint: address,
            usdPrice: price.usdPrice,
            source: "jupiter-price-v3" as const,
            plan: jupiterPlanLabel(),
            retrievedAt: price.retrievedAt ?? Date.now(),
            decimals: mint.decimals,
          }
        : null,
    });
  } catch (err) {
    log.error("mint route failed", { address, error: err instanceof Error ? err.message : String(err) });
    return errorResponse("upstream_unavailable", "Onchain verification failed — try again.", 502, String(err instanceof Error ? err.message : err));
  }
}
