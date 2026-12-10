/**
 * Method reference — the definitions behind every number Depthline produces,
 * expressed in-app so the instrument is auditable without reading the repo.
 * Deterministic content only; mirrors docs/CALCULATIONS.md.
 */

import type { Provenance } from "@/lib/types";

export interface MethodFormula {
  expr: string;
  note: string;
}

export interface MethodEntry {
  id: string;
  n: string;
  title: string;
  body: string;
  formulas?: MethodFormula[];
  rules?: string[];
  /** provenance classes, drawn with the glyphs the product uses */
  sources?: { kind: Provenance["kind"]; body: string }[];
  /** draw the annotated example profile under this section */
  figure?: boolean;
}

export const METHOD_SECTIONS: MethodEntry[] = [
  {
    id: "normalization",
    n: "01",
    title: "Normalization",
    body: "Token amounts are integers (bigint) everywhere. Sizes convert via decimal-string math — never floating point — so a 9-decimal token measures exactly. Verified onchain decimals are the source of truth; any provider number that disagrees is excluded.",
    formulas: [
      { expr: "human(raw, d) = raw / 10^d", note: "display only" },
      { expr: "raw(usd, price, d) = round(usd / price × 10^d)", note: "via string shift, not float math" },
    ],
  },
  {
    id: "pricing",
    n: "02",
    title: "Reference pricing",
    body: "Every value anchors to a sourced Jupiter Price v3 reference price at quote time. Stablecoins are priced, never assumed at $1 — peg deviation is computed and shown. Output is valued at the debt asset’s own sourced price, not its face amount.",
    formulas: [
      { expr: "referenceValue(raw, price, d) = human(raw, d) × price", note: "" },
      { expr: "pegDeviation = |price − 1| × 100", note: "stables only" },
    ],
  },
  {
    id: "quotes",
    n: "03",
    title: "Quote semantics",
    body: "Each rung is a live quote. Execution cost measures what the sale actually lost vs reference value — spread, depth impact, and fees together — not the provider’s separate price-impact figure.",
    formulas: [
      { expr: "executionCost = referenceValue − quotedOutputValue", note: "USD" },
      { expr: "executionCostPct = executionCost / referenceValue × 100", note: "signed" },
    ],
    rules: [
      "Jupiter’s price-impact metric gets its own column — never added to execution cost.",
      "Worst-case output applies your slippage setting. Separate concept from the cost constraint.",
      "A quote is a snapshot — valid only against its route’s pools at quoteAt.",
    ],
  },
  {
    id: "capacity",
    n: "04",
    title: "Capacity estimation",
    body: "Capacity is observed, never extrapolated. Sizes quote ascending; the engine then bisects between the last pass and first breach to pinpoint the cliff.",
    figure: true,
    formulas: [
      { expr: "pass(i) ⇔ quote exists ∧ executionCostPct ≤ constraint", note: "" },
      { expr: "capacity = max passing size", note: "bounded by tested range" },
      { expr: "uncovered = max(0, exposure − capacity)", note: "" },
    ],
    rules: [
      "If the largest tested size passes, capacity is reported as at least that size, and the reading is marked untested beyond it.",
      "Failed and unroutable sizes stay in the report — never dropped, never interpolated.",
      "The cliff is the first breach. Routing can be non-monotonic — a larger size may still pass.",
    ],
  },
  {
    id: "market",
    n: "05",
    title: "Market structure",
    body: "Pool reserves (TVL) and executable liquidity (quotes) are different numbers — always shown separately. Volatility: Parkinson estimator over daily candles from the most liquid pool.",
    formulas: [
      { expr: "σ = sqrt( 1/(4 ln2) · mean( ln(H/L)² ) ) × √365", note: "annualized; ≥5 candles" },
    ],
    rules: [
      "Pools dedupe by address before any total is taken.",
      "Freshness travels with every datum: quotes flag stale past 120s; market and holder data show retrieval age.",
    ],
  },
  {
    id: "concentration",
    n: "06",
    title: "Concentration",
    body: "Concentration is account-level where it can be: CoinGecko’s labelled top holders, else the largest token accounts onchain. One entity can hold many accounts, and vault/custody balances can’t be separated here. Read it as a floor on true concentration — never an accusation.",
    formulas: [{ expr: "share(i) = balance_raw / supply_raw", note: "ratio of raw integers" }],
    rules: [
      "CoinGecko entity labels (exchange, protocol, treasury) show when present.",
      "Top 5 accounts above 50% of supply is a caution.",
      "Without an account list, CoinGecko’s top-10 share stands in — labelled as a distribution, and a caution above 50%.",
      "Mint/freeze authority is stated verbatim — an onchain fact, not a control-risk claim.",
    ],
  },
  {
    id: "provenance",
    n: "07",
    title: "Provenance taxonomy",
    body: "Every number carries exactly one source class. The product marks each with the same shape everywhere, so a value’s origin is readable at a glance; the full detail (endpoint, plan, retrieval time) is one hover away.",
    sources: [
      { kind: "onchain", body: "A verified Solana RPC fact, checkable on any explorer." },
      { kind: "coingecko", body: "Provider market data, with endpoint and retrieval time." },
      { kind: "jupiter", body: "Quotes, prices and token metadata, with endpoint and retrieval time." },
      { kind: "derived", body: "Computed here, under the definitions on this page." },
      { kind: "user", body: "A value you set. It travels with the reading." },
      { kind: "unavailable", body: "Couldn’t be measured. Stated with the reason, never estimated." },
    ],
  },
  {
    id: "failure",
    n: "08",
    title: "Failure handling",
    body: "Nothing fails silently. Missing data is reported missing and carried forward: Depthline would rather show a gap than invent a number.",
    rules: [
      "Mint not found onchain — hard stop. No report.",
      "Provider/mint decimal mismatch — item excluded and flagged.",
      "No pool data but a live route exists — the run proceeds and the market section says pool data is missing.",
      "No holder data from any source — the section shows unavailable, with the reason.",
      "Stale quotes — every row carries its timestamp; the report shows total age.",
    ],
  },
];

export const NON_GOALS = [
  "No wallets. No signing. No transactions. No onchain writes.",
  "No composite risk score. No automatic LTV recommendation.",
  "No AI narrative — every sentence is deterministic and templated.",
  "Not an oracle. No price-feed claims.",
  "No guarantee of future liquidation — quotes are snapshots.",
];
