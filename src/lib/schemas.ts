/**
 * Runtime validation: user input (Route Handler params/bodies) and every
 * provider response. A schema mismatch is a provider failure — never coerced.
 */
import { z } from "zod";
import { isValidSolanaAddress } from "./addr";

/** Canonical Ed25519 pubkey: base58 text that decodes to exactly 32 bytes and re-encodes identically. */
export const SolanaAddress = z
  .string()
  .refine((v) => isValidSolanaAddress(v), "not a 32-byte base58 Solana address");

export const EngineSchema = z.enum(["onchain-dex", "aggregated-rfq"]);

export const ScenarioSchema = z.object({
  collateralMint: SolanaAddress,
  debtMint: SolanaAddress,
  exposureUsd: z.number().positive().max(1_000_000_000),
  impactConstraintPct: z.number().min(0.05).max(100),
  ladderUsd: z.array(z.number().positive().max(1_000_000_000)).min(1).max(12),
  slippageBps: z.number().int().min(1).max(1000),
  engines: z.array(EngineSchema).min(1).max(2),
});
export type ScenarioInput = z.infer<typeof ScenarioSchema>;

export const QuoteRequestSchema = z.object({
  collateralMint: SolanaAddress,
  debtMint: SolanaAddress,
  sizeUsd: z.number().positive().max(1_000_000_000),
  slippageBps: z.number().int().min(1).max(1000),
  engine: EngineSchema,
});

// ---- provider payload schemas (Solana JSON-RPC) --------------------------
export const RpcResponse = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.number(), z.string()]),
  result: z.unknown().optional(),
  error: z.object({ code: z.number(), message: z.string() }).optional(),
});

export const MintAccountInfo = z.object({
  value: z
    .object({
      owner: z.string(),
      data: z.object({
        parsed: z.object({
          type: z.string(),
          info: z.object({
            decimals: z.number(),
            supply: z.string(),
            mintAuthority: z.string().nullable().optional(),
            freezeAuthority: z.string().nullable().optional(),
            isInitialized: z.boolean(),
          }),
        }),
      }),
    })
    .nullable()
    .optional(),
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
export const CgTokenData = z.object({
  attributes: z.object({
    address: z.string(),
    name: z.string(),
    symbol: z.string(),
    price_usd: z.number().nullable().optional(),
    total_reserve_in_usd: z.number().nullable().optional(),
    fdv_usd: z.number().nullable().optional(),
    market_cap_usd: z.number().nullable().optional(),
    volume_usd: z.object({
      h24: z.number().nullable().optional(),
    }).optional(),
    coingecko_coin_id: z.string().nullable().optional(),
    gt_score: z.number().nullable().optional(),
    gt_score_details: z.unknown().nullable().optional(),
    gt_verified: z.boolean().nullable().optional(),
    is_honeypot: z.boolean().nullable().optional(),
    disc: z.unknown().nullable().optional(),
  }),
});

/**
 * Lenient numeric: upstreams mix numbers and numeric strings (GT mirror emits
 * strings for every numeric field). Values are coerced, never dropped.
 */
const numeric = z
  .union([z.number(), z.string()])
  .transform((v) => (typeof v === "number" ? v : Number(v)));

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
      ohlcv_list: z.array(
        z.union([
          z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
          // API sometimes returns numeric strings in older windows
          z.tuple([z.number(), z.string(), z.string(), z.string(), z.string(), z.string()]),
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
    usdPrice: z.number(),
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
