/** Method notes rendered on landing + report — deterministic text only. */
export const PROVENANCE_METHODS: { label: string; body: string }[] = [
  {
    label: "onchain",
    body: "Solana RPC facts — mint fields and token accounts. Verifiable on any explorer.",
  },
  {
    label: "coingecko",
    body: "Market data from CoinGecko Onchain (GeckoTerminal) — pools, OHLCV, holder labels.",
  },
  {
    label: "jupiter",
    body: "Live quotes and reference prices. Onchain lane: AMM pools only. Aggregated lane: may include RFQ market makers — always labelled separately.",
  },
  {
    label: "derived",
    body: "Calculated here from documented formulas. Full spec on the Method page.",
  },
  {
    label: "your input",
    body: "Your exposure, cost limit, and ladder. They travel with the report.",
  },
];
