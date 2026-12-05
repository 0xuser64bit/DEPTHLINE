/**
 * Method reference — the definitions behind every number DEPTHLINE produces,
 * expressed in-app so the instrument is auditable without reading the repo.
 * Deterministic content only; mirrors docs/CALCULATIONS.md.
 */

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
}

export const METHOD_SECTIONS: MethodEntry[] = [
  {
    id: "normalization",
    n: "01",
    title: "Normalization",
    body: "Raw token amounts are integers (bigint) everywhere. Sizes are sized into raw units with decimal-string math, never floating point, so a 9-decimal token is measured exactly. The verified onchain mint decimals are the single source of truth; a provider number is excluded if its decimals disagree.",
    formulas: [
      { expr: "human(raw, d) = raw / 10^d", note: "display only" },
      { expr: "raw(usd, price, d) = round(usd / price × 10^d)", note: "via string shift, not float math" },
    ],
  },
  {
    id: "pricing",
    n: "02",
    title: "Reference pricing",
    body: "Every value is anchored to a sourced reference price at quote time — Jupiter Price v3 first, CoinGecko onchain second. Stablecoins are never assumed to be worth $1: their peg deviation is computed and shown. Quoted output is valued at the debt asset's own sourced price, not its face amount.",
    formulas: [
      { expr: "referenceValue(raw, price, d) = human(raw, d) × price", note: "" },
      { expr: "pegDeviation = |price − 1| × 100", note: "stables only" },
    ],
  },
  {
    id: "quotes",
    n: "03",
    title: "Quote semantics",
    body: "Each ladder rung is a live quotation. Execution cost is measured against the reference value of the exact raw amount sold — capturing spread, depth impact, and fees together — not the provider's separate price-impact figure.",
    formulas: [
      { expr: "executionCost = referenceValue − quotedOutputValue", note: "USD" },
      { expr: "executionCostPct = executionCost / referenceValue × 100", note: "signed" },
    ],
    rules: [
      "Jupiter's own price-impact metric is displayed in its own column and never summed with execution cost.",
      "Worst-case output applies your configured slippage tolerance — a separate concept from the constraint.",
      "A quote is a point-in-time snapshot, valid only against the route's pools at quoteAt.",
    ],
  },
  {
    id: "capacity",
    n: "04",
    title: "Capacity estimation",
    body: "Capacity is observed, never extrapolated. The engine quotes sizes ascending, then bisects the gap between the last passing size and the first failing size to locate the cliff.",
    formulas: [
      { expr: "pass(i) ⇔ quote exists ∧ executionCostPct ≤ constraint", note: "" },
      { expr: "capacity = max passing size", note: "bounded by tested range" },
      { expr: "uncovered = max(0, exposure − capacity)", note: "" },
    ],
    rules: [
      "If the largest tested size passes, capacity reads “≥ this size; the true maximum was not tested.”",
      "Failed and unroutable sizes are recorded and shown — never dropped, never interpolated.",
      "The cliff is the first violation; routing can be non-monotonic, so a larger size may occasionally pass.",
    ],
  },
  {
    id: "market",
    n: "05",
    title: "Market structure",
    body: "Pool reserves (TVL) and executable liquidity (quotes) are different numbers and are always presented as such. Volatility uses the Parkinson estimator over daily candles from the most liquid pool.",
    formulas: [
      { expr: "σ = sqrt( 1/(4 ln2) · mean( ln(H/L)² ) ) × √365", note: "annualized; ≥5 candles" },
    ],
    rules: [
      "Pools are deduped by address before any total is taken.",
      "Freshness is carried per datum: quotes flag stale past 120s, market data past 15min, holders past 60min.",
    ],
  },
  {
    id: "concentration",
    n: "06",
    title: "Concentration",
    body: "Holder concentration is account-level: multiple accounts can belong to one entity, and vaults or exchange custody cannot be separated here. It is a floor on true concentration, never an accusation.",
    formulas: [{ expr: "share(i) = balance_raw / supply_raw", note: "ratio of raw integers" }],
    rules: [
      "Entity labels from CoinGecko (exchange, protocol, treasury) are displayed when present.",
      "Authority presence (mint, freeze) is stated verbatim as an onchain fact — not as a control-risk claim.",
    ],
  },
  {
    id: "provenance",
    n: "07",
    title: "Provenance taxonomy",
    body: "Every number carries exactly one source class, rendered as a badge beside it.",
    rules: [
      "chain — a verified Solana RPC fact, checkable on any explorer",
      "coingecko — provider market data (endpoint + retrieval time)",
      "jupiter — quotes, prices, token metadata (endpoint + retrieval time)",
      "derived — computed here under the definitions on this page",
      "assumption — a value you configured; it travels with the report",
      "absent — unavailable, stated with a reason; never estimated",
    ],
  },
  {
    id: "failure",
    n: "08",
    title: "Failure handling",
    body: "Nothing fails silently. Absent data is reported as absent and the report carries the gap forward; the instrument degrades honestly rather than fabricating a number.",
    rules: [
      "Mint not found onchain — hard stop; no report is produced.",
      "Decimal mismatch between provider and mint — the item is excluded and flagged.",
      "No pool data but a live route exists — proceed; market sections are labelled “no pool data”.",
      "No holders without an Analyst or Helius key — the section renders unavailable with the reason.",
      "Stale quotes — every ladder row carries its timestamp; the report shows total age.",
    ],
  },
];

export const NON_GOALS = [
  "No wallets, no signing, no transactions, no onchain writes of any kind.",
  "No composite risk score and no automatic LTV recommendation.",
  "No AI-generated narrative — every sentence is deterministic and templated.",
  "No price-feed claims: this report is not an oracle.",
  "No guarantee of future liquidation outcomes — quotes are snapshots.",
];
