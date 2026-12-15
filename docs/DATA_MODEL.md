# DATA_MODEL — internal types

All types in `src/lib/types.ts`. Provider responses normalize into these shapes before
any calculation; Zod schemas in `src/lib/schemas.ts`.

```ts
// ---- provenance ----------------------------------------------------------
type Provenance =
  | { kind: "onchain"; source: "helius" | "public-rpc"; retrievedAt: number }
  | { kind: "coingecko"; endpoint: string; plan: "analyst" | "demo" | "keyless-mirror" | "public-v3"; retrievedAt: number }
  | { kind: "jupiter"; endpoint: string; plan: "free-key" | "keyless"; retrievedAt: number }
  | { kind: "derived"; spec: string /* CALCULATIONS.md §ref */ }
  | { kind: "user" }
  | { kind: "unavailable"; reason: string };

// ---- market identity -----------------------------------------------------
interface MintVerification {
  address: string;                 // validated base58, 32-byte
  exists: boolean;
  program: "spl-token" | "token-2022" | string;
  decimals: number;
  supplyRaw: string;               // bigint-as-string
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isInitialized: boolean;
  provenance: Provenance;
}

interface TokenIdentity {
  address: string;
  symbol: string;
  name: string;
  icon?: string;
  coingeckoId?: string;
  organicScore?: number;
  organicScoreLabel?: "low" | "medium" | "high";
  honeypot?: boolean;              // CG info, when present
  gtScore?: number;                // CG gt_score when present
  provenance: Provenance;
}

// ---- market quality ------------------------------------------------------
interface ReferencePrice {
  mint: string;
  usdPrice: number;
  source: "jupiter-price-v3" | "coingecko";
  retrievedAt: number;
  blockId?: string;
  plan?: "free-key" | "keyless";    // Jupiter access tier at retrieval
  decimals?: number;                // provider-reported; must match verified mint
}

interface PoolSummary {
  address: string;
  dex: string;
  baseMint: string; quoteMint: string;
  reserveUsd: number;
  volumeUsd24h: number;
  priceUsd: number;
  createdAt?: number;
  provenance: Provenance;
}

interface VolatilityStat {
  annualizedParkinson: number | null;   // null ⇒ insufficient_history
  windowDays: number;
  candleCount: number;
  provenance: Provenance;
}

interface MarketQuality {
  pools: PoolSummary[];              // deduped by address
  totalReserveUsd: number;           // derived: sum of deduped pools (reserve ≠ executable)
  volumeUsd24h: number;
  volatility: VolatilityStat;
  liquidityStability?: { removed7dUsd: number; added7dUsd: number; provenance: Provenance };
  dataGaps: string[];
}

// ---- concentration -------------------------------------------------------
interface HolderAccount {
  address: string;                  // token account (NOT beneficial owner)
  rawAmount: string;
  sharePct: number;                 // of verified supply
  walletTag?: string;               // CG label (exchange/protocol/treasury) if present
}

interface Concentration {
  accounts: HolderAccount[];        // top-20 (RPC) or top-40 (CG, when available); empty for distribution
  top5SharePct: number | null;      // derived; null when data absent (or distribution basis)
  top10SharePct: number | null;
  basis: "token-accounts" | "coingecko-holders" | "coingecko-distribution";
  holderCount?: number | null;      // when the source reports it
  provenance: Provenance;
}

// ---- token search --------------------------------------------------------
interface TokenSearchResult {
  address: string;                  // canonical mint
  symbol: string;
  name: string;
  icon?: string;
  usdPrice?: number;
  liquidityUsd?: number;
}

// ---- scenario ------------------------------------------------------------
interface Scenario {
  collateralMint: string;
  debtMint: string;                 // default USDC
  exposureUsd: number;              // required liquidation size
  impactConstraintPct: number;      // max acceptable shortfall %
  ladderUsd: number[];              // ascending quote sizes
  slippageBps: number;              // Jupiter quote param (worst-case output)
  engines: ("onchain-dex" | "aggregated-rfq")[];
}

// ---- quotes & capacity ---------------------------------------------------
interface QuoteRow {
  sizeUsd: number;
  engine: "onchain-dex" | "aggregated-rfq";
  status: "quoted" | "failed" | "no_route";
  inputRaw?: string;
  inputUsd?: number;                // derived from inputRaw × refPrice(collateral)
  outRaw?: string;
  outputUsd?: number;               // derived from outRaw × refPrice(debt)
  referenceOutputUsd?: number;      // derived per CALCULATIONS §3
  shortfallUsd?: number;
  shortfallPct?: number;            // signed
  apiPriceImpactPct?: number | null;// provider metric, displayed separately
  worstCaseOutputRaw?: string;      // otherAmountThreshold
  worstCaseUsd?: number;            // otherAmountThreshold valued at debt decimals
  legs?: { label: string; percent: number }[];
  router?: string | null;           // /order only; "jupiterz" ⇒ RFQ visible
  quoteAt: number;
  error?: string;
}

interface CapacityResult {
  rows: QuoteRow[];
  maxObservedPassingUsd: number | null;
  cliffIndex: number | null;        // first failing size
  uncoveredUsd: number | null;      // max(0, exposure − maxObservedPassingUsd)
  boundNote: string | null;         // "≥ largest passing; beyond untested" etc.
}

// ---- report --------------------------------------------------------------
interface Finding {
  id: string;
  severity: "info" | "caution" | "flag";
  title: string;
  body: string;                     // templated deterministic text only
  evidence: { label: string; provenance: Provenance; value?: string }[];
}

interface AnalysisReport {
  version: "1";
  createdAt: number;
  scenario: Scenario;
  identity: { mint: MintVerification; token: TokenIdentity | null };
  referencePrices: ReferencePrice[];   // collateral + debt (+pegDeviation)
  marketQuality: MarketQuality | null; // null when pool discovery is unavailable
  concentration: Concentration | null;
  capacity: CapacityResult;
  findings: Finding[];
  verdict:
    | "capacity_sufficient" | "capacity_partial" | "capacity_insufficient"
    | "capacity_unknown" | "no_executable_route" | "insufficient_data";
  dataCompleteness: { present: string[]; missing: { key: string; reason: string }[] };
}
```

## Invariants (enforced by Zod + unit tests)

1. Every number in the UI traces to `Provenance` — badges render from this data,
   never from hardcoded claims.
2. Raw amounts are strings; conversion to human units happens at the edge only.
3. `sharePct` is computed from raw balances against onchain total supply (the
   verified mint supply on the report path), never a provider's total supply.
4. Quote rows are never filtered silently — failed rows remain in `rows`.
5. `scenario` is embedded in the report (assumptions travel with the evidence).
