import { NextRequest } from "next/server";
import { SolanaAddress } from "@/lib/schemas";
import { verifyMint } from "@/lib/providers/solana";
import { tokenMeta, referencePrices } from "@/lib/providers/jupiter";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { env } from "@/lib/env";
import type { TokenIdentity } from "@/lib/types";


export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) {
    return errorResponse("invalid_address", "not a valid Solana address (base58, 32 bytes)", 400);
  }

  try {
      const mint = await verifyMint(address);
      if (!mint) {
        return errorResponse("not_found", "no mint account exists at this address", 404);
      }
      const [meta, prices] = await Promise.all([
        tokenMeta(address).catch(() => null),
        referencePrices([address]).catch(() => ({} as Record<string, { usdPrice: number }>)),
      ]);
      const price = prices[address];
      const token: TokenIdentity | null = meta
        ? {
            address: meta.address,
            symbol: meta.symbol,
            name: meta.name,
            icon: meta.icon,
            organicScore: meta.organicScore ?? undefined,
            organicScoreLabel: meta.organicScoreLabel ?? undefined,
            provenance: { kind: "jupiter", endpoint: "/tokens/v2/search", plan: env.jupiterKey ? "free-key" : "keyless", retrievedAt: Date.now() },
          }
        : null;
      return okResponse({
        mint,
        token,
        referencePrice: price
          ? { mint: address, usdPrice: price.usdPrice, source: "jupiter-price-v3", retrievedAt: Date.now(), decimals: mint.decimals }
          : null,
      });
    } catch (err) {
      return errorResponse("upstream_unavailable", "onchain verification failed — try again", 502, String(err instanceof Error ? err.message : err));
    }
  }
