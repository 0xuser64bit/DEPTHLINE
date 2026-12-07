/**
 * Token identity assembly: Jupiter Token API metadata (symbol/name/icon/
 * organic score) enriched with the CoinGecko onchain snapshot (gt_score,
 * honeypot flag, coingecko id) — both fetched concurrently, either may
 * fail independently. The CG snapshot path was previously dead code, so
 * the gt_score badge and honeypot finding could never appear.
 */
import { jupiterPlanLabel } from "@/lib/env";
import { tokenMeta } from "@/lib/providers/jupiter";
import { tokenSnapshot } from "@/lib/providers/coingecko";
import type { TokenIdentity } from "@/lib/types";

export async function fetchTokenIdentity(mint: string): Promise<TokenIdentity | null> {
  const [meta, snapshot] = await Promise.all([
    tokenMeta(mint).catch(() => null),
    tokenSnapshot(mint).catch(() => null),
  ]);

  if (meta) {
    return {
      address: meta.address,
      symbol: meta.symbol,
      name: meta.name,
      icon: meta.icon,
      organicScore: meta.organicScore ?? undefined,
      organicScoreLabel: meta.organicScoreLabel ?? undefined,
      gtScore: snapshot?.gtScore ?? undefined,
      honeypot: snapshot?.honeypot ?? undefined,
      coingeckoId: snapshot?.coingeckoId ?? undefined,
      // One provenance per identity: prefer the CG snapshot when present
      // (it carries the gt_score/honeypot evidence and also symbol/name);
      // Jupiter-only fields (icon, organic score) share its fetch window.
      provenance: snapshot?.provenance ?? {
        kind: "jupiter",
        endpoint: "/tokens/v2/search",
        plan: jupiterPlanLabel(),
        retrievedAt: meta.retrievedAt,
      },
    };
  }
  if (snapshot) {
    return {
      address: snapshot.address,
      symbol: snapshot.symbol,
      name: snapshot.name,
      gtScore: snapshot.gtScore ?? undefined,
      honeypot: snapshot.honeypot ?? undefined,
      coingeckoId: snapshot.coingeckoId ?? undefined,
      provenance: snapshot.provenance,
    };
  }
  return null;
}
