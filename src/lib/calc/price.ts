/**
 * Reference pricing (docs/CALCULATIONS.md §2).
 * Stablecoins are never assumed $1 — deviation is computed and displayed.
 *
 * All raw/human conversions delegate to amount.ts (single implementation):
 * an earlier local copy parsed `Number.toPrecision` exponent notation
 * ("2.00000000000e-7") as the integer 2, sizing a $0.0000004 quote as $4.
 */
import { humanAmount, rawAmount } from "./amount";

export interface PricePair {
  collateral: { mint: string; usdPrice: number; decimals: number };
  debt: { mint: string; usdPrice: number; decimals: number };
}

/** Deviation of a stable-like price from $1, in percent. */
export function pegDeviationPct(usdPrice: number): number {
  return Math.abs(usdPrice - 1) * 100;
}

/** USD value of a raw amount (bigint-safe: raw→human is exact to 15 digits). */
export function usdValueOf(raw: bigint, usdPrice: number, decimals: number): number {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 20) {
    throw new Error(`unsupported decimals: ${decimals}`);
  }
  return humanAmount(raw, decimals) * usdPrice;
}

/** Raw input amount for a USD sell size. */
export function rawForUsd(sizeUsd: number, usdPrice: number, decimals: number): bigint {
  if (!Number.isFinite(sizeUsd) || sizeUsd < 0) throw new Error(`unsupported size: ${sizeUsd}`);
  if (!Number.isFinite(usdPrice) || usdPrice <= 0) throw new Error(`unsupported price: ${usdPrice}`);
  return rawAmount(sizeUsd / usdPrice, decimals);
}
