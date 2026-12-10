/**
 * Token identity assembly: Jupiter Token API metadata (symbol/name/icon/
 * organic score) enriched with CoinGecko's token info (honeypot flag, GT
 * score, coingecko id) — fetched concurrently, either may fail
 * independently.
 */
import { jupiterPlanLabel } from "@/lib/env";
import { tokenMeta, type JupTokenMeta } from "@/lib/providers/jupiter";
import { tokenInfo, type CgTokenInfo } from "@/lib/providers/coingecko";
import type { TokenIdentity } from "@/lib/types";

export interface IdentityOptions {
  /** A token-search read already in flight (so one request serves identity and price). */
  meta?: Promise<JupTokenMeta | null>;
  /**
   * "fallback" reads CoinGecko's token info only when Jupiter knows nothing
   * about the mint. The page's identity path uses it: the info read is paced
   * on the keyless mirror behind the market read, and the market route
   * fetches it (and returns its flags) anyway.
   */
  info?: "always" | "fallback";
}

export async function fetchTokenIdentity(mint: string, opts: IdentityOptions = {}): Promise<TokenIdentity | null> {
  const metaP = (opts.meta ?? tokenMeta(mint)).catch(() => null);
  if (opts.info === "fallback") {
    const meta = await metaP;
    return assembleIdentity(meta, meta ? null : await tokenInfo(mint).catch(() => null));
  }
  const [meta, info] = await Promise.all([metaP, tokenInfo(mint).catch(() => null)]);
  return assembleIdentity(meta, info);
}

export function assembleIdentity(meta: JupTokenMeta | null, info: CgTokenInfo | null): TokenIdentity | null {
  if (meta) {
    return {
      address: meta.address,
      symbol: meta.symbol,
      name: meta.name,
      icon: meta.icon,
      organicScore: meta.organicScore ?? undefined,
      organicScoreLabel: meta.organicScoreLabel ?? undefined,
      gtScore: info?.gtScore ?? undefined,
      honeypot: info?.honeypot ?? undefined,
      coingeckoId: info?.coingeckoId ?? undefined,
      // One provenance per identity: CoinGecko's when it contributed the
      // honeypot evidence (the field a finding cites), otherwise Jupiter's.
      provenance:
        info && info.honeypot !== null
          ? info.provenance
          : {
              kind: "jupiter",
              endpoint: "/tokens/v2/search",
              plan: jupiterPlanLabel(),
              retrievedAt: meta.retrievedAt,
            },
    };
  }
  if (info) {
    return {
      address: info.address,
      symbol: info.symbol,
      name: info.name,
      gtScore: info.gtScore ?? undefined,
      honeypot: info.honeypot ?? undefined,
      coingeckoId: info.coingeckoId ?? undefined,
      provenance: info.provenance,
    };
  }
  return null;
}
