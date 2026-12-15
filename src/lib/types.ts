/**
 * Internal domain types — see docs/ARCHITECTURE.md §7. Provider responses are
 * normalized into these shapes before any calculation touches them.
 * Raw token amounts are bigint-as-string everywhere.
 */

// ---- provenance ----------------------------------------------------------
export type Provenance =
  | { kind: "onchain"; source: "helius" | "public-rpc"; retrievedAt: number }
  | { kind: "coingecko"; endpoint: string; plan: "analyst" | "demo" | "keyless-mirror" | "public-v3"; retrievedAt: number }
  | { kind: "jupiter"; endpoint: string; plan: "free-key" | "keyless"; retrievedAt: number }
  | { kind: "derived"; spec: string }
  | { kind: "user" }
  | { kind: "unavailable"; reason: string };

// ---- market identity -----------------------------------------------------
export interface MintVerification {
  address: string;
  exists: boolean;
  program: "spl-token" | "token-2022" | string;
  decimals: number;
  supplyRaw: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isInitialized: boolean;
  provenance: Provenance;
}

export interface TokenIdentity {
  address: string;
  symbol: string;
  name: string;
  icon?: string;
  coingeckoId?: string;
  organicScore?: number;
  organicScoreLabel?: "low" | "medium" | "high";
  honeypot?: boolean;
  gtScore?: number;
  provenance: Provenance;
}

/** One match from token search — enough to pick the token and open its preflight. */
export interface TokenSearchResult {
  address: string;
  symbol: string;
  name: string;
  icon?: string;
  usdPrice?: number;
  liquidityUsd?: number;
}

// ---- market quality ------------------------------------------------------
export interface ReferencePrice {
  mint: string;
  usdPrice: number;
  source: "jupiter-price-v3" | "coingecko";
  retrievedAt: number;
  blockId?: string;
  /** Where the feed was read (the token search carries the same Price v3 value and block) */
  endpoint?: "/price/v3" | "/tokens/v2/search";
  /** Jupiter access tier at retrieval — provenance must not claim "free-key" keylessly */
  plan?: "free-key" | "keyless";
  /** provider-reported decimals; must match the verified mint or be flagged */
  decimals?: number;
}

export interface PoolSummary {
  address: string;
  dex: string;
  baseMint: string;
  quoteMint: string;
  reserveUsd: number;
  volumeUsd24h: number;
  priceUsd: number;
  createdAt?: number;
  provenance: Provenance;
}

export interface OhlcvCandle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface VolatilityStat {
  annualizedParkinson: number | null;
  windowDays: number;
  candleCount: number;
  provenance: Provenance;
}

export interface MarketQuality {
  pools: PoolSummary[];
  totalReserveUsd: number;
  volumeUsd24h: number;
  volatility: VolatilityStat;
  liquidityStability?: { removed7dUsd: number; added7dUsd: number; provenance: Provenance };
  dataGaps: string[];
}

// ---- concentration -------------------------------------------------------
export interface HolderAccount {
  address: string;
  rawAmount: string;
  sharePct: number;
  walletTag?: string;
}

export interface Concentration {
  /** empty for the distribution basis, which reports shares, not accounts */
  accounts: HolderAccount[];
  top5SharePct: number | null;
  top10SharePct: number | null;
  /**
   * coingecko-holders: labelled top holders (Analyst) · token-accounts: the
   * largest token accounts onchain · coingecko-distribution: CoinGecko's
   * top-10 share of supply, when neither account-level source is available
   */
  basis: "token-accounts" | "coingecko-holders" | "coingecko-distribution";
  /** total holders, when the source reports it */
  holderCount?: number | null;
  provenance: Provenance;
}

// ---- scenario ------------------------------------------------------------
export type Engine = "onchain-dex" | "aggregated-rfq";

export interface Scenario {
  collateralMint: string;
  debtMint: string;
  exposureUsd: number;
  impactConstraintPct: number;
  ladderUsd: number[];
  slippageBps: number;
  engines: Engine[];
}

// ---- quotes & capacity ---------------------------------------------------
export type QuoteStatus = "quoted" | "failed" | "no_route";

export interface QuoteRow {
  sizeUsd: number;
  engine: Engine;
  status: QuoteStatus;
  inputRaw?: string;
  inputUsd?: number;
  outRaw?: string;
  outputUsd?: number;
  referenceOutputUsd?: number;
  shortfallUsd?: number;
  shortfallPct?: number;
  apiPriceImpactPct?: number | null;
  worstCaseOutputRaw?: string;
  /** otherAmountThreshold valued in USD at quote time (debt-decimal aware) */
  worstCaseUsd?: number;
  legs?: { label: string; percent: number }[];
  router?: string | null;
  quoteAt: number;
  error?: string;
}

export interface CapacityResult {
  rows: QuoteRow[];
  maxObservedPassingUsd: number | null;
  cliffIndex: number | null;
  uncoveredUsd: number | null;
  boundNote: string | null;
}

// ---- findings & report ---------------------------------------------------
export type Severity = "info" | "caution" | "flag";

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  body: string;
  evidence: { label: string; provenance: Provenance; value?: string }[];
}

export type Verdict =
  | "capacity_sufficient"
  | "capacity_partial"
  | "capacity_insufficient"
  | "capacity_unknown"
  | "no_executable_route"
  | "insufficient_data";

export interface AnalysisReport {
  version: "1";
  createdAt: number;
  scenario: Scenario;
  identity: { mint: MintVerification; token: TokenIdentity | null };
  referencePrices: ReferencePrice[];
  marketQuality: MarketQuality | null;
  concentration: Concentration | null;
  capacity: CapacityResult;
  findings: Finding[];
  verdict: Verdict;
  dataCompleteness: { present: string[]; missing: { key: string; reason: string }[] };
}
