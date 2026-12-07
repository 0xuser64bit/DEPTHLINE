/**
 * Holder-concentration assembly — the single CG → onchain fallback path
 * shared by /api/holders, /api/market (CG-only, latency-bounded), and
 * server-side report assembly. Accounts are token accounts, not
 * beneficial owners; that limitation is labeled wherever this renders.
 */
import { topHolders, coingeckoTier } from "@/lib/providers/coingecko";
import { topTokenAccounts, rpcProvenance } from "@/lib/providers/solana";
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

/**
 * Full fallback: CoinGecko (entity labels) → onchain token accounts.
 * The onchain read fail-fasts and caches (see solana.ts), so keyless
 * deployments degrade in seconds with an explicit note, never a hang.
 */
export async function fetchConcentration(
  mint: string,
): Promise<{ concentration: Concentration | null; note: string | null }> {
  const cg = await coingeckoConcentration(mint);
  if (cg) return { concentration: cg, note: null };

  const rpc = await topTokenAccounts(mint).catch(() => null);
  if (rpc && rpc.accounts.length > 0) {
    const note =
      coingeckoTier() !== "keyless"
        ? "CoinGecko holder labels unavailable — showing onchain token accounts (top 20)"
        : null;
    return {
      concentration: concentrationFromAccounts(rpc.accounts, "token-accounts", rpcProvenance(rpc.retrievedAt)),
      note,
    };
  }
  return {
    concentration: null,
    note: "No holder source available — CoinGecko holders need an Analyst key, and the onchain snapshot was unavailable.",
  };
}
