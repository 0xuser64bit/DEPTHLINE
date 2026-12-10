/**
 * Report assembly — server-side integrity boundary. The client supplies
 * raw quote outputs (re-quoting here would cost another full ladder);
 * everything else is server-verified in the route: mint + debt decimals
 * onchain, reference prices freshly fetched, token/market/concentration
 * re-assembled server-side. Shortfall/capacity/findings are always
 * recomputed here so a tampered client cannot fabricate derived numbers.
 */
import { ScenarioSchema } from "@/lib/schemas";
import { z } from "zod";
import { buildCapacity } from "@/lib/calc/capacity";
import { enrichQuote, QuoteDecimals } from "@/lib/calc/quote";
import { assess } from "@/lib/calc/assessment";
import { dedupePools, totalReserveUsd } from "@/lib/calc/market";
import type {
  AnalysisReport,
  Concentration,
  MarketQuality,
  MintVerification,
  QuoteRow,
  ReferencePrice,
  TokenIdentity,
} from "@/lib/types";

const RAW_AMOUNT = /^\d+$/;

export const ReportRequest = z.object({
  scenario: ScenarioSchema,
  mint: z.custom<MintVerification>((v) => !!v && typeof v === "object" && "decimals" in v && "supplyRaw" in v),
  debtVerification: z
    .object({
      decimals: z.number().int().min(0).max(20),
    })
    .optional(),
  token: z.custom<TokenIdentity | null>((v) => v === null || typeof v === "object"),
  market: z.custom<MarketQuality | null>((v) => v === null || typeof v === "object"),
  concentration: z.custom<Concentration | null>((v) => v === null || typeof v === "object"),
  // Accepted for compatibility but IGNORED by the route, which re-fetches
  // reference prices server-side (client-supplied prices could fabricate
  // shortfalls). Kept optional so API clients need not send them.
  prices: z.array(z.custom<ReferencePrice>((v) => !!v && typeof v === "object" && "usdPrice" in v)).optional().default([]),
  rawQuotes: z
    .array(
      z.object({
        sizeUsd: z.number().finite().positive().max(1_000_000_000),
        engine: z.enum(["onchain-dex", "aggregated-rfq"]),
        status: z.enum(["quoted", "failed", "no_route"]),
        inputRaw: z.string().regex(RAW_AMOUNT),
        outRaw: z.string().regex(RAW_AMOUNT).optional(),
        otherRaw: z.string().regex(RAW_AMOUNT).optional(),
        priceImpactPct: z.number().finite().nullable().optional(),
        legs: z
          .array(z.object({ label: z.string(), percent: z.number().finite(), ammKey: z.string().optional() }))
          .optional(),
        router: z.string().nullable().optional(),
        quoteAt: z.number().finite().nonnegative(),
        error: z.string().nullish(),
      }),
    )
    .max(64),
});
export type ReportRequestInput = z.infer<typeof ReportRequest>;

export function buildReport(input: ReportRequestInput): AnalysisReport {
  const { scenario, mint, token, market, concentration } = input;

  const prices: ReferencePrice[] = input.prices.map((p) => ({ ...p }));
  const collateral = prices.find((p) => p.mint === scenario.collateralMint);
  const debt = prices.find((p) => p.mint === scenario.debtMint);
  const pricesForQuote = { collateral, debt };
  const decimals: QuoteDecimals = { collateral: mint.decimals, debt: 6 };

  // debt decimals: prefer verified onchain decimals passed via debt verification
  if (input.debtVerification) decimals.debt = input.debtVerification.decimals;
  const rows: QuoteRow[] = input.rawQuotes.map((q) =>
    enrichQuote(
      {
        sizeUsd: q.sizeUsd,
        engine: q.engine,
        inputRaw: q.inputRaw,
        outRaw: q.outRaw,
        otherRaw: q.otherRaw,
        priceImpactPct: q.priceImpactPct,
        legs: (q.legs ?? []).map((l) => ({ label: l.label, percent: l.percent, ammKey: l.ammKey ?? "" })),
        router: q.router,
        quoteAt: q.quoteAt,
        status: q.status,
        error: q.error ?? undefined,
      },
      pricesForQuote,
      decimals,
    ),
  );

  const capacity = buildCapacity(rows, scenario.exposureUsd, scenario.impactConstraintPct);

  const marketQuality: MarketQuality | null = market
    ? {
        ...market,
        pools: dedupePools(market.pools),
        totalReserveUsd: totalReserveUsd(market.pools),
      }
    : null;

  const { findings, verdict } = assess({
    scenario,
    mint,
    token,
    prices,
    market: marketQuality,
    concentration,
    capacity,
  });

  // data completeness
  const present: string[] = [];
  const missing: { key: string; reason: string }[] = [];
  if (token) present.push("token-identity");
  else missing.push({ key: "token-identity", reason: "No metadata source responded" });
  if (marketQuality && marketQuality.pools.length > 0) present.push("pool-discovery");
  else missing.push({ key: "pool-discovery", reason: "No pool data available" });
  if (marketQuality?.volatility.annualizedParkinson != null) present.push("volatility");
  else
    missing.push({
      key: "volatility",
      reason: !marketQuality || marketQuality.pools.length === 0
        ? "No pool data to sample OHLCV"
        : marketQuality.dataGaps.includes("ohlcv-unavailable")
          ? "The OHLCV read failed or was rate-limited"
          : "Insufficient OHLCV history",
    });
  if (concentration && (concentration.accounts.length > 0 || concentration.top10SharePct !== null))
    present.push("holder-concentration");
  else
    missing.push({
      key: "holder-concentration",
      reason:
        "No holder data available (CoinGecko’s distribution was not reported or could not be read; account-level lists need an Analyst key, Helius or a private RPC)",
    });
  if (capacity.rows.some((r) => r.status === "quoted")) present.push("executable-quotes");
  else missing.push({ key: "executable-quotes", reason: "No quote succeeded at any tested size" });

  return {
    version: "1",
    createdAt: Date.now(),
    scenario,
    identity: { mint, token },
    referencePrices: prices,
    marketQuality,
    concentration,
    capacity,
    findings,
    verdict,
    dataCompleteness: { present, missing },
  };
}
