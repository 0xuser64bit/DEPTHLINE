/**
 * A sounding reduced to what the upstream quote returned. Derived numbers
 * (values, execution cost, capacity) are always recomputed from these by the
 * report builder, never carried over. Shared by the ladder route (which
 * assembles the reading from its own quotes) and the client's fallback
 * POST /api/report (a stream that ended before the reading was assembled).
 * Dependency-free so it stays out of the way of the client bundle.
 */
import type { Engine, QuoteRow } from "@/lib/types";

export interface RawQuote {
  sizeUsd: number;
  engine: Engine;
  status: QuoteRow["status"];
  inputRaw: string;
  outRaw?: string;
  otherRaw?: string;
  priceImpactPct?: number | null;
  legs?: { label: string; percent: number; ammKey?: string }[];
  router?: string | null;
  quoteAt: number;
  error?: string;
}

export function rawQuotesFromRows(rows: QuoteRow[]): RawQuote[] {
  return rows.map((r) => ({
    sizeUsd: r.sizeUsd,
    engine: r.engine,
    status: r.status,
    inputRaw: r.inputRaw ?? "0",
    outRaw: r.outRaw,
    otherRaw: r.worstCaseOutputRaw,
    priceImpactPct: r.apiPriceImpactPct,
    legs: r.legs,
    router: r.router,
    quoteAt: r.quoteAt,
    error: r.error,
  }));
}
