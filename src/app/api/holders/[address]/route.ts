import { NextRequest } from "next/server";
import { SolanaAddress } from "@/lib/schemas";
import { topTokenAccounts } from "@/lib/providers/solana";
import { topHolders, coingeckoTier } from "@/lib/providers/coingecko";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { env } from "@/lib/env";
import type { Concentration, Provenance } from "@/lib/types";


/** Holder concentration. Preference: CoinGecko (wallet_tag) → onchain accounts. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) return errorResponse("invalid_address", "not a valid Solana address", 400);

  try {
    const cg = await topHolders(address).catch(() => null);
    if (cg && cg.length > 0) {
      const plan = coingeckoTier() === "analyst" ? "analyst" : coingeckoTier() === "demo" ? "demo" : "keyless-mirror";
      const provenance: Provenance = {
        kind: "coingecko",
        endpoint: "/onchain/networks/solana/tokens/{mint}/top_holders",
        plan,
        retrievedAt: Date.now(),
      };
      return okResponse({
        concentration: {
          accounts: cg,
          top5SharePct: cg.slice(0, 5).reduce((a, h) => a + h.sharePct, 0),
          top10SharePct: cg.slice(0, 10).reduce((a, h) => a + h.sharePct, 0),
          basis: "coingecko-holders",
          provenance,
        } satisfies Concentration,
        note: null,
      });
    }

    const rpc = await topTokenAccounts(address).catch(() => null);
    if (rpc && rpc.length > 0) {
      const provenance: Provenance = {
        kind: "onchain",
        source: env.heliusKey ? "helius" : "public-rpc",
        retrievedAt: Date.now(),
      };
      const note =
        cg === null && coingeckoTier() !== "keyless"
          ? "CoinGecko holders unavailable — showing onchain token accounts (top-20)"
          : null;
      return okResponse({
        concentration: {
          accounts: rpc,
          top5SharePct: rpc.slice(0, 5).reduce((a, h) => a + h.sharePct, 0),
          top10SharePct: rpc.slice(0, 10).reduce((a, h) => a + h.sharePct, 0),
          basis: "token-accounts",
          provenance,
        } satisfies Concentration,
        note,
      });
    }

    return okResponse({
      concentration: null,
      note: "no holder source available (CoinGecko top_holders needs Analyst key; onchain snapshot unavailable)",
    });
  } catch (err) {
    return okResponse({ concentration: null, note: err instanceof Error ? err.message : "unavailable" });
  }
}
