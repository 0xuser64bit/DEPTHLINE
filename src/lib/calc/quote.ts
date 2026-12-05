/**
 * Quote enrichment (docs/CALCULATIONS.md §3).
 * shortfall measures total execution cost vs reference prices at quote time.
 * Jupiter's own priceImpactPct is carried separately and never mixed in.
 */
import { usdValueOf } from "./price";
import type { QuoteRow, ReferencePrice } from "@/lib/types";

export interface EnrichInputs {
  sizeUsd: number;
  engine: QuoteRow["engine"];
  inputRaw: string;
  outRaw: string | undefined;
  otherRaw?: string | undefined;
  priceImpactPct?: number | null | undefined;
  legs: { label: string; percent: number; ammKey: string }[];
  router?: string | null;
  quoteAt: number;
  status?: QuoteRow["status"];
  error?: string;
}

/** Verified mint decimals — the single normalization source (CALCULATIONS §0). */
export interface QuoteDecimals {
  collateral: number;
  debt: number;
}

export function enrichQuote(
  e: EnrichInputs,
  prices: { collateral?: ReferencePrice; debt?: ReferencePrice },
  decimals: QuoteDecimals,
): QuoteRow {
  const base: QuoteRow = {
    sizeUsd: e.sizeUsd,
    engine: e.engine,
    status: e.status ?? "quoted",
    inputRaw: e.inputRaw,
    quoteAt: e.quoteAt,
    error: e.error,
    router: e.router ?? undefined,
  };

  if (e.status === "failed" || e.status === "no_route") {
    return base;
  }
  const c = prices.collateral;
  const d = prices.debt;
  if (!c || !d || e.outRaw === undefined) {
    return { ...base, status: "failed", error: e.error ?? "missing reference price" };
  }
  const mismatch =
    (c.decimals !== undefined && c.decimals !== decimals.collateral) ||
    (d.decimals !== undefined && d.decimals !== decimals.debt);
  if (mismatch) {
    return {
      ...base,
      status: "failed",
      error: "decimal mismatch between verified mint and provider price — row excluded",
    };
  }

  const inputUsd = usdValueOf(BigInt(e.inputRaw), c.usdPrice, decimals.collateral);
  const referenceOutputUsd = inputUsd;
  const outputUsd = usdValueOf(BigInt(e.outRaw), d.usdPrice, decimals.debt);
  const shortfallUsd = referenceOutputUsd - outputUsd;
  const shortfallPct = referenceOutputUsd !== 0 ? (shortfallUsd / referenceOutputUsd) * 100 : 0;

  // Worst-case output (minimum out under slippage) valued with the verified
  // debt decimals — the UI previously divided raw by 1e6, which is 1000x
  // wrong for 9-decimal debt assets like SOL.
  let worstCaseUsd: number | undefined;
  if (e.otherRaw !== undefined && /^\d+$/.test(e.otherRaw)) {
    worstCaseUsd = usdValueOf(BigInt(e.otherRaw), d.usdPrice, decimals.debt);
  }

  return {
    ...base,
    status: "quoted",
    inputUsd,
    outRaw: e.outRaw,
    outputUsd,
    referenceOutputUsd,
    shortfallUsd,
    shortfallPct,
    apiPriceImpactPct: e.priceImpactPct ?? null,
    worstCaseOutputRaw: e.otherRaw,
    worstCaseUsd,
    legs: e.legs.map((l) => ({ label: l.label, percent: l.percent })),
  };
}
