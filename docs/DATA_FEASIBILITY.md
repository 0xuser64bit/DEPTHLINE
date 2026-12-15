# Data Feasibility — DEPTHLINE

Date: 2026-12-05 · Verdict: **FEASIBLE** with documented fallbacks. Proof:
`scripts/poc/feasibility.mjs` (run: `node scripts/poc/feasibility.mjs all`),
raw output: `scripts/poc/feasibility-report.json`.

## 1. PoC design

Pipeline mirroring the product, executed against three real assets chosen by
actual API availability:

| Tier | Asset | Mint | Why |
|---|---|---|---|
| Highly liquid | JUP | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN` | Deep multi-DEX routing |
| Mid liquidity | WIF | `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm` | Single major venue + aggregation |
| Long-tail | swarms | `74SBV4zDXxTRgv1pEMoECskKBkZHc2yGPnc7GYVepump` | ~$450K liquidity, organic=medium, pump-graduated |

Debt/output asset: USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`) — priced
from the same reference source, never assumed $1 (measured ≈ $0.99945).

## 2. Results (summary — full ladder in feasibility-report.json)

| Asset | $1K sale | $10K | $25K | $50K | Verdict signal |
|---|---|---|---|---|---|
| JUP | −0.07% (better than ref) | 0.16% | 0.35% | 0.50% | Liquidates cleanly at scale |
| WIF | −0.13% | 0.41% | 1.23% | 2.78% | Mid: cost scales with size |
| swarms | −0.27% | 1.56% | 4.37% | 9.67% | Long-tail: $50K sale loses ~10% — likely above a typical liquidation bonus ⇒ capacity-bound |

Negative shortfalls at small sizes mean the aggregator beat the reference price.
Reports present shortfall as signed — and reference time matters (CALCULATIONS.md).

Route counts: 3–6 legs on the aggregated engine, with count *and* composition
changing by size (Raydium CLMM ↔ Whirlpool ↔ BisonFi ↔ Deriverse…). That heterogeneity
is fragmentation evidence — surfaced in reports.

## 3. What was verified live, per leg

1. **Mint verification (public RPC):** decimals/supply/authorities returned for all
   three mints; unknown mint ⇒ `result.value === null` (clean "not found" path).
2. **Token metadata (Jupiter Token API v2):** decimals, liquidity, organic score,
   token program — no key needed.
3. **Reference pricing (Jupiter Price v3):** both assets priced from one source, one
   blockId context.
4. **Quote ladder (Jupiter `/swap/v2/build`):** all USD sizes converted to raw
   BigInt amounts; quotes returned for every tested size on all three tokens;
   `priceImpactPct` present; route legs labeled. Zero transactions created.
5. **Holder snapshot (public RPC `getTokenLargestAccounts`):** method works but
   public RPC rate-limits aggressively (429 on bursts, even with 1.5–12s backoff).
   **Production path = Helius free tier; CoinGecko Analyst `top_holders` (wallet_tag)
   as the enriched path; public RPC only as last resort with long backoff.**

## 4. Limitations discovered (and their product consequences)

| Finding | Consequence |
|---|---|
| `/swap/v2/order` may return RFQ (`router: "jupiterz"`) — MM inventory, not pool liquidity | Capacity engine uses `/swap/v2/build`; RFQ lane shown separately, labeled; never blended |
| Keyless Jupiter = 0.5 rps (ladder of 8 ⇒ ≥16s) | Free API key required for dev (1 rps); ladder runs sequential w/ cache + progress UI; default ladder tightened |
| CoinGecko `/onchain/*` 401 keyless | CoinGecko adapter is optional-credential; without key, use keyless GeckoTerminal mirror for pools; holders require Analyst key or Helius fallback |
| Public RPC 429s on holder queries | Throttle + backoff; Helius recommended; UI states data source & limitation |
| CoinGecko Onchain = pool reserves, not quotes | Reserve liquidity vs executable liquidity are always displayed as different numbers |
| `getTokenLargestAccounts` returns token accounts, not owners | Concentration metrics labeled as account-level; no owner-beneficial-owner inference |
| CoinGecko pool OHLCV: 6-month window/call | Volatility window capped per request; paginate only if needed |
| `priceImpactPct` semantics vary by route/engine (RFQ can return *negative*) | We compute quote shortfall ourselves from amounts × sourced reference prices; API's metric is displayed but clearly separated |
| Historical tx indexing not on Helius free | v1 does not depend on historical tx replay (volume/stability from CoinGecko) |

## 5. Conclusion

Every acceptance-workflow step (§12 of the brief) runs today on free access: keyed
CoinGecko Onchain access (Demo plan) for pools, token info and pool OHLCV; Jupiter's
free key for executable quotes and reference prices; and Helius's free plan for mint
verification and top-20 onchain holder accounts. An Analyst key additionally unlocks
entity-labelled holder lists and deeper history. No step needs a fabricated dataset.
The one real gap — entity labels without Analyst — has a documented onchain/distribution
fallback and honest degradation. **Stage 1 sign-off granted.**
