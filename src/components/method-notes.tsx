/** Method notes rendered on landing + report — deterministic text only. */
export const PROVENANCE_METHODS: { label: string; body: string }[] = [
  {
    label: "onchain",
    body: "read directly from Solana (mint account fields, token accounts) via RPC — verifiable on any explorer.",
  },
  {
    label: "coingecko",
    body: "market data reported by CoinGecko's onchain (GeckoTerminal) coverage — pools, OHLCV, holder labels.",
  },
  {
    label: "jupiter",
    body: "live quotations and reference prices from Jupiter. The onchain lane routes across AMM pools only; the aggregated lane may include RFQ market makers and is labeled separately.",
  },
  {
    label: "derived",
    body: "computed here from the above under documented formulas (docs/CALCULATIONS.md) — every formula is linked from the number.",
  },
  {
    label: "your input",
    body: "assumptions you configured — exposure, constraint, ladder. These travel with the report.",
  },
];
