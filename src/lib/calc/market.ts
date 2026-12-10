/**
 * Market-quality metrics (docs/CALCULATIONS.md §5).
 * Reserve liquidity ≠ executable liquidity — kept separate by design.
 */
import type { OhlcvCandle, PoolSummary, VolatilityStat } from "@/lib/types";

/** Dedupe pools by address (pools endpoint + pool detail may overlap). */
export function dedupePools(pools: PoolSummary[]): PoolSummary[] {
  const seen = new Map<string, PoolSummary>();
  for (const p of pools) {
    const existing = seen.get(p.address);
    if (!existing || p.reserveUsd > existing.reserveUsd) seen.set(p.address, p);
  }
  return [...seen.values()].sort((a, b) => b.reserveUsd - a.reserveUsd);
}

export function totalReserveUsd(pools: PoolSummary[]): number {
  return dedupePools(pools).reduce((acc, p) => acc + (Number.isFinite(p.reserveUsd) ? p.reserveUsd : 0), 0);
}

const DAY_MS = 86_400_000;

/**
 * Parkinson realized volatility from daily OHLCV highs/lows (annualized
 * √365). Needs ≥5 usable candles; null otherwise (never a fabricated
 * number). The window is the span the usable candles cover, first day to
 * last: the provider returns up to 90, and a quiet pool skips days.
 */
export function parkinsonVolatility(candles: OhlcvCandle[] | null): VolatilityStat {
  // l must be strictly positive: ln(h/0) = ∞ would otherwise produce an
  // infinite “volatility” that still counted as present data.
  const usable = (candles ?? []).filter((c) => c.h > 0 && c.l > 0 && c.h >= c.l);
  const times = usable.map((c) => c.t);
  const windowDays = usable.length ? Math.round((Math.max(...times) - Math.min(...times)) / DAY_MS) + 1 : 0;
  if (usable.length < 5) {
    return {
      annualizedParkinson: null,
      windowDays,
      candleCount: usable.length,
      provenance: { kind: "unavailable", reason: `insufficient history: ${usable.length} usable candles` },
    };
  }
  const ln2 = Math.log(2);
  const meanLogHL = usable.reduce((acc, c) => acc + Math.log(c.h / c.l) ** 2, 0) / (4 * ln2 * usable.length);
  const annualized = Math.sqrt(meanLogHL * 365);
  return {
    annualizedParkinson: Number.isFinite(annualized) ? annualized : null,
    windowDays,
    candleCount: usable.length,
    provenance: { kind: "derived", spec: "CALCULATIONS.md §5 parkinson-volatility" },
  };
}

export function freshnessLabel(retrievedAt: number, now = Date.now()): string {
  const ageS = Math.max(0, Math.round((now - retrievedAt) / 1000));
  if (ageS < 60) return `${ageS}s ago`;
  if (ageS < 3600) return `${Math.round(ageS / 60)}m ago`;
  return `${Math.round(ageS / 3600)}h ago`;
}

/** Quote staleness: quotes older than this are flagged in the UI. */
export const QUOTE_STALE_MS = 120_000;
