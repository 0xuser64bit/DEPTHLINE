/**
 * Runtime validation: user input (Route Handler params/bodies) and every
 * provider response. A schema mismatch is a provider failure — never coerced.
 */
import { z } from "zod";
import { isValidSolanaAddress } from "./addr";
import { normalizeLadder, orderEngines } from "./scenario";

/** Canonical Ed25519 pubkey: base58 text that decodes to exactly 32 bytes and re-encodes identically. */
export const SolanaAddress = z
  .string()
  .refine((v) => isValidSolanaAddress(v), "Not a 32-byte base58 Solana address.");

export const EngineSchema = z.enum(["onchain-dex", "aggregated-rfq"]);

/** Selling a token into itself has no price impact to measure. */
function distinctMints(s: { collateralMint: string; debtMint: string }) {
  return s.collateralMint !== s.debtMint;
}
const SAME_MINT = { message: "The collateral and the asset the sale receives must be different tokens.", path: ["debtMint"] };

export const ScenarioSchema = z
  .object({
    collateralMint: SolanaAddress,
    debtMint: SolanaAddress,
    exposureUsd: z.number().positive().max(1_000_000_000),
    impactConstraintPct: z.number().min(0.05).max(100),
    ladderUsd: z.array(z.number().positive().max(1_000_000_000)).min(1).max(12),
    slippageBps: z.number().int().min(1).max(1000),
    engines: z.array(EngineSchema).min(1).max(2),
  })
  .refine(distinctMints, SAME_MINT)
  // Normalize at the server boundary too: an API client may send sizes out
  // of order or repeat a lane, and the documented contract is a ladder quoted
  // smallest-first with each lane once (onchain DEX before aggregated).
  .transform((s) => ({
    ...s,
    ladderUsd: normalizeLadder(s.ladderUsd),
    engines: orderEngines(s.engines),
  }));
export const QuoteRequestSchema = z.object({
  collateralMint: SolanaAddress,
  debtMint: SolanaAddress,
  sizeUsd: z.number().positive().max(1_000_000_000),
  slippageBps: z.number().int().min(1).max(1000),
  engine: EngineSchema,
}).refine(distinctMints, SAME_MINT);

// ---- decoded share-link reports -------------------------------------------
// Fragment links are untrusted input: anything in the URL can be crafted, so a
// decoded payload must prove it has the complete AnalysisReport shape before the
// workbench dereferences identity/capacity/findings during rendering.
const finite = z.number().finite();
const finiteOrNull = finite.nullable();
const finiteOrNullOptional = finite.nullable().optional();
const uintRaw = z.string().regex(/^\d+$/);

export const ProvenanceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("onchain"), source: z.enum(["helius", "public-rpc"]), retrievedAt: finite }),
  z.object({
    kind: z.literal("coingecko"),
    endpoint: z.string(),
    plan: z.enum(["analyst", "demo", "keyless-mirror", "public-v3"]),
    retrievedAt: finite,
  }),
  z.object({
    kind: z.literal("jupiter"),
    endpoint: z.string(),
    plan: z.enum(["free-key", "keyless"]),
    retrievedAt: finite,
  }),
  z.object({ kind: z.literal("derived"), spec: z.string() }),
  z.object({ kind: z.literal("user") }),
  z.object({ kind: z.literal("unavailable"), reason: z.string() }),
]);

const MintVerificationSchema = z.object({
  address: SolanaAddress,
  exists: z.boolean(),
  program: z.string(),
  decimals: z.number().int().min(0).max(20),
  supplyRaw: uintRaw,
  mintAuthority: z.string().nullable().optional(),
  freezeAuthority: z.string().nullable().optional(),
  isInitialized: z.boolean(),
  provenance: ProvenanceSchema,
});

export const TokenIdentitySchema = z.object({
  address: SolanaAddress,
  symbol: z.string(),
  name: z.string(),
  icon: z.string().optional(),
  coingeckoId: z.string().optional(),
  organicScore: finite.optional(),
  organicScoreLabel: z.enum(["low", "medium", "high"]).optional(),
  honeypot: z.boolean().optional(),
  gtScore: finite.optional(),
  provenance: ProvenanceSchema,
});

const ReferencePriceSchema = z.object({
  mint: SolanaAddress,
  usdPrice: finite,
  source: z.enum(["jupiter-price-v3", "coingecko"]),
  retrievedAt: finite,
  blockId: z.string().optional(),
  endpoint: z.enum(["/price/v3", "/tokens/v2/search"]).optional(),
  plan: z.enum(["free-key", "keyless"]).optional(),
  decimals: z.number().int().min(0).max(20).optional(),
});

const PoolSummarySchema = z.object({
  address: z.string().min(1),
  dex: z.string(),
  baseMint: z.string(),
  quoteMint: z.string(),
  reserveUsd: finiteOrNull,
  volumeUsd24h: finiteOrNull,
  priceUsd: finiteOrNull,
  createdAt: finiteOrNullOptional,
  provenance: ProvenanceSchema,
});

const VolatilityStatSchema = z.object({
  annualizedParkinson: finiteOrNull,
  windowDays: finite,
  candleCount: finite,
  provenance: ProvenanceSchema,
});

export const MarketQualitySchema = z.object({
  pools: z.array(PoolSummarySchema),
  totalReserveUsd: finite,
  volumeUsd24h: finite,
  volatility: VolatilityStatSchema,
  liquidityStability: z
    .object({ removed7dUsd: finite, added7dUsd: finite, provenance: ProvenanceSchema })
    .optional(),
  dataGaps: z.array(z.string()),
});

const HolderAccountSchema = z.object({
  address: z.string().min(1),
  rawAmount: uintRaw,
  sharePct: finite,
  walletTag: z.string().optional(),
});

export const ConcentrationSchema = z.object({
  accounts: z.array(HolderAccountSchema),
  top5SharePct: finiteOrNull,
  top10SharePct: finiteOrNull,
  basis: z.enum(["token-accounts", "coingecko-holders", "coingecko-distribution"]),
  holderCount: finiteOrNull.optional(),
  provenance: ProvenanceSchema,
});

const QuoteRowSchema = z.object({
  sizeUsd: finite.positive(),
  engine: EngineSchema,
  status: z.enum(["quoted", "failed", "no_route"]),
  inputRaw: uintRaw.optional(),
  inputUsd: finiteOrNullOptional,
  outRaw: uintRaw.optional(),
  outputUsd: finiteOrNullOptional,
  referenceOutputUsd: finiteOrNullOptional,
  shortfallUsd: finiteOrNullOptional,
  shortfallPct: finiteOrNullOptional,
  apiPriceImpactPct: finiteOrNullOptional,
  worstCaseOutputRaw: uintRaw.optional(),
  worstCaseUsd: finiteOrNullOptional,
  legs: z.array(z.object({ label: z.string(), percent: finiteOrNull })).optional(),
  router: z.string().nullable().optional(),
  quoteAt: finite,
  error: z.string().optional(),
});

const CapacityResultSchema = z
  .object({
    rows: z.array(QuoteRowSchema).max(64),
    maxObservedPassingUsd: finiteOrNull,
    cliffIndex: z.number().int().nullable(),
    uncoveredUsd: finiteOrNull,
    boundNote: z.string().nullable(),
  })
  .refine((c) => c.cliffIndex === null || (c.cliffIndex >= 0 && c.cliffIndex < c.rows.length), {
    message: "cliffIndex out of range",
    path: ["cliffIndex"],
  });

const FindingSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(["info", "caution", "flag"]),
  title: z.string(),
  body: z.string(),
  evidence: z.array(
    z.object({ label: z.string(), provenance: ProvenanceSchema, value: z.string().optional() }),
  ),
});

/**
 * What the page already holds about the asset, sent with a run so the
 * reading is assembled from the same context the page shows (and without
 * spending another keyless read on it). The quotes and prices are always
 * the server's own; this is display context, as in POST /api/report.
 */
export const LadderContextSchema = z.object({
  token: TokenIdentitySchema.nullable(),
  market: MarketQualitySchema.nullable(),
  concentration: ConcentrationSchema.nullable(),
});

export const AnalysisReportSchema = z.object({
  version: z.literal("1"),
  createdAt: finite,
  scenario: ScenarioSchema,
  identity: z.object({ mint: MintVerificationSchema, token: TokenIdentitySchema.nullable() }),
  referencePrices: z.array(ReferencePriceSchema),
  marketQuality: MarketQualitySchema.nullable(),
  concentration: ConcentrationSchema.nullable(),
  capacity: CapacityResultSchema,
  findings: z.array(FindingSchema),
  verdict: z.enum([
    "capacity_sufficient",
    "capacity_partial",
    "capacity_insufficient",
    "capacity_unknown",
    "no_executable_route",
    "insufficient_data",
  ]),
  dataCompleteness: z.object({
    present: z.array(z.string()),
    missing: z.array(z.object({ key: z.string(), reason: z.string() })),
  }),
});

// ---- provider payload schemas (Solana JSON-RPC) --------------------------
export const RpcResponse = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.number(), z.string()]),
  result: z.unknown().optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional(),
});

/**
 * getAccountInfo (jsonParsed) for any address. Only the envelope is
 * required: a wallet's data is raw ["", "base64"] and a program's parses to
 * something else entirely, and both are answers ("not a mint"), not
 * malformed responses. The data is read with the shapes below.
 */
export const AccountInfo = z.object({
  value: z
    .object({
      owner: z.string(),
      executable: z.boolean().optional(),
      data: z.unknown(),
    })
    .nullable()
    .optional(),
});

export const ParsedMintData = z.object({
  parsed: z.object({
    type: z.literal("mint"),
    info: z.object({
      decimals: z.number(),
      supply: z.string(),
      mintAuthority: z.string().nullable().optional(),
      freezeAuthority: z.string().nullable().optional(),
      isInitialized: z.boolean(),
    }),
  }),
});

export const ParsedTokenAccountData = z.object({
  parsed: z.object({ type: z.literal("account"), info: z.object({ mint: z.string() }) }),
});

export const LargestAccounts = z.object({
  value: z
    .array(
      z.object({
        address: z.string(),
        amount: z.string(),
        decimals: z.number(),
        uiAmount: z.number().nullable().optional(),
        uiAmountString: z.string().nullable().optional(),
      }),
    )
    .nullable()
    .optional(),
});

// ---- CoinGecko onchain ----------------------------------------------------

/**
 * Lenient numeric: upstreams mix numbers and numeric strings (GT mirror emits
 * strings for every numeric field). Values are coerced, never dropped.
 */
const numeric = z
  .union([z.number(), z.string()])
  .transform((v) => (typeof v === "number" ? v : Number(v)));

/**
 * `/tokens/{address}/info` — the token endpoint that carries the honeypot
 * flag, the GT score and the holder distribution. (The plain
 * `/tokens/{address}` endpoint has none of them, verified live: reading it
 * meant the honeypot finding could never fire.) The live API reports
 * `is_honeypot` as "yes" | "no" | "unknown"; booleans are accepted too.
 */
export const CgTokenInfo = z.object({
  data: z.object({
    attributes: z.object({
      address: z.string(),
      name: z.string(),
      symbol: z.string(),
      coingecko_coin_id: z.string().nullable().optional(),
      gt_score: numeric.nullable().optional(),
      is_honeypot: z.union([z.boolean(), z.string()]).nullable().optional(),
      holders: z
        .object({
          count: numeric.nullable().optional(),
          distribution_percentage: z.object({ top_10: numeric.nullable().optional() }).nullable().optional(),
          last_updated: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
    }),
  }),
});

export const CgTokenPools = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.object({
        address: z.string(),
        name: z.string(),
        pool_created_at: z.string().nullable().optional(),
        base_token_price_usd: numeric.nullable().optional(),
        reserve_in_usd: numeric.nullable().optional(),
        volume_usd: z
          .object({ h24: numeric.nullable().optional() })
          .nullable()
          .optional(),
        transactions: z.unknown().optional(),
        relationships: z.unknown().optional(),
      }),
      relationships: z
        .object({
          dex: z.object({ data: z.object({ id: z.string() }) }).optional(),
          base_token: z.unknown().optional(),
          quote_token: z.unknown().optional(),
        })
        .optional(),
    }),
  ),
});

export const CgOhlcv = z.object({
  data: z.object({
    attributes: z.object({
      // Upstream mixes numbers and numeric strings across windows.
      ohlcv_list: z.array(
        z.tuple([
          z.union([z.number(), z.string()]),
          z.union([z.number(), z.string()]),
          z.union([z.number(), z.string()]),
          z.union([z.number(), z.string()]),
          z.union([z.number(), z.string()]),
          z.union([z.number(), z.string()]),
        ]),
      ),
    }),
  }),
});

export const CgTopHolders = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        address: z.string(),
        balance: z.union([z.number(), z.string()]),
        share: z.number().nullable().optional(),
        wallet_tag: z.string().nullable().optional(),
        is_contract: z.boolean().nullable().optional(),
        owner_address: z.string().nullable().optional(),
      }),
    }),
  ),
});

// ---- Jupiter ---------------------------------------------------------------
export const JupPriceV3 = z.record(
  z.string(),
  z.object({
    // A mint the provider can’t price may come back null/absent; one unpriced
    // asset must not fail the whole batch.
    usdPrice: z.number().nullable().optional(),
    blockId: z.number().optional(),
    decimals: z.number().optional(),
    liquidity: z.number().nullable().optional(),
    priceChange24h: z.number().nullable().optional(),
  }),
);

export const JupTokenSearch = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    symbol: z.string(),
    icon: z.string().nullable().optional(),
    decimals: z.number(),
    totalSupply: z.number().nullable().optional(),
    liquidity: z.number().nullable().optional(),
    organicScore: z.number().nullable().optional(),
    organicScoreLabel: z.string().nullable().optional(),
    tokenProgram: z.string().nullable().optional(),
    isVerified: z.boolean().nullable().optional(),
    // the Price v3 feed's value and block, as the search reports it
    usdPrice: z.number().nullable().optional(),
    priceBlockId: z.number().nullable().optional(),
    topHolders: z
      .array(
        z.object({
          address: z.string(),
          uiAmount: z.number().nullable().optional(),
          pct: z.number().nullable().optional(),
          name: z.string().nullable().optional(),
        }),
      )
      .nullable()
      .optional(),
  }),
);

const SwapLeg = z.object({
  percent: z.number().nullable().optional(),
  swapInfo: z.object({
    ammKey: z.string(),
    label: z.string().nullable(),
    inputMint: z.string(),
    outputMint: z.string(),
    inAmount: z.string(),
    outAmount: z.string(),
  }),
});

const SwapCommon = {
  inAmount: z.string(),
  outAmount: z.string(),
  otherAmountThreshold: z.string().optional(),
  slippageBps: z.number().optional(),
  priceImpactPct: z.string().nullable().optional(),
  routePlan: z.array(SwapLeg),
};

/** /swap/v2/build — Metis onchain routing (raw instructions are ignored). */
export const JupBuildQuote = z.object({
  ...SwapCommon,
  inputMint: z.string(),
  outputMint: z.string(),
});

/** /swap/v2/order — meta-aggregator (may be RFQ; `router` is surfaced).
 * NOTE: /order responses omit inputMint/outputMint (unlike /build). */
export const JupOrderQuote = z.object({ ...SwapCommon, router: z.string().nullable().optional() });
