/**
 * Holder-concentration assembly — the one fallback path shared by
 * /api/holders, /api/market and server-side report assembly.
 *
 *   CoinGecko top holders (Analyst: labelled entities)
 *   → onchain token accounts (Helius or a private RPC: public RPCs refuse it)
 *   → CoinGecko's holder distribution (top-10 share; any plan, keyless too)
 *
 * Accounts are token accounts, not beneficial owners, and the distribution
 * is a share, not a list; those limits are labelled wherever this renders.
 */
import { topHolders, tokenInfo, coingeckoTier, type CgTokenInfo } from "@/lib/providers/coingecko";
import { topTokenAccounts, rpcProvenance, holderSnapshotSupported } from "@/lib/providers/solana";
import type { Concentration, HolderAccount, Provenance } from "@/lib/types";

export function concentrationFromAccounts(
  accounts: HolderAccount[],
  basis: Concentration["basis"],
  provenance: Provenance,
): Concentration {
  return {
    accounts,
    top5SharePct: accounts.slice(0, 5).reduce((a, h) => a + h.sharePct, 0),
    top10SharePct: accounts.slice(0, 10).reduce((a, h) => a + h.sharePct, 0),
    basis,
    provenance,
  };
}

/** CoinGecko's top-10 share as a concentration reading, or null when it reported none. */
export function distributionConcentration(info: CgTokenInfo | null): Concentration | null {
  if (!info?.holders) return null;
  return {
    accounts: [],
    top5SharePct: null,
    top10SharePct: info.holders.top10Pct,
    basis: "coingecko-distribution",
    holderCount: info.holders.count,
    provenance: info.provenance,
  };
}

function cgProvenance(retrievedAt: number): Provenance {
  const tier = coingeckoTier();
  return {
    kind: "coingecko",
    endpoint: "/onchain/networks/solana/tokens/{mint}/top_holders",
    plan: tier === "analyst" ? "analyst" : tier === "demo" ? "demo" : "keyless-mirror",
    retrievedAt,
  };
}

/** CoinGecko holders only (Analyst-gated; null on keyless/demo/failure). */
export async function coingeckoConcentration(mint: string): Promise<Concentration | null> {
  const cg = await topHolders(mint).catch(() => null);
  if (!cg || cg.accounts.length === 0) return null;
  return concentrationFromAccounts(cg.accounts, "coingecko-holders", cgProvenance(cg.retrievedAt));
}

function lowerFirst(s: string): string {
  // "CoinGecko" keeps its capital
  return s.startsWith("CoinGecko") ? s : s.charAt(0).toLowerCase() + s.slice(1);
}

/** Why no account-level holder list exists, in the reader's terms. */
export function accountLevelGap(): string {
  const cg = coingeckoTier() === "analyst" ? "CoinGecko returned no top holders" : "CoinGecko’s holder list needs an Analyst key";
  const rpc = holderSnapshotSupported()
    ? "the onchain snapshot didn’t respond"
    : "an onchain snapshot needs a Helius key or a private RPC (public RPCs refuse it)";
  return `${cg}, and ${rpc}.`;
}

/**
 * The full chain. `distribution: false` stops after the account-level
 * sources: /api/holders leaves the distribution to /api/market, which reads
 * CoinGecko's token info anyway — two routes fetching it at once would each
 * spend a paced keyless call.
 */
export async function fetchConcentration(
  mint: string,
  opts: { distribution?: boolean } = {},
): Promise<{ concentration: Concentration | null; note: string | null }> {
  const cg = await coingeckoConcentration(mint);
  if (cg) return { concentration: cg, note: null };

  const rpc = await topTokenAccounts(mint).catch(() => null);
  if (rpc && rpc.accounts.length > 0) {
    return {
      concentration: concentrationFromAccounts(rpc.accounts, "token-accounts", rpcProvenance(rpc.retrievedAt)),
      note: coingeckoTier() === "analyst" ? "CoinGecko holder labels unavailable — showing onchain token accounts (top 20)" : null,
    };
  }

  if (opts.distribution !== false) {
    const info = await tokenInfo(mint).catch(() => undefined);
    const dist = distributionConcentration(info ?? null);
    if (dist) return { concentration: dist, note: null };
    if (info === undefined) {
      return {
        concentration: null,
        note: `No holder data is available: CoinGecko’s distribution couldn’t be read just now (its keyless service may be rate-limited), ${lowerFirst(accountLevelGap())}`,
      };
    }
  }
  return { concentration: null, note: `No holder data is available: ${accountLevelGap()}` };
}
