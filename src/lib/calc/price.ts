/**
 * Reference pricing (docs/CALCULATIONS.md §2).
 * Stablecoins are never assumed $1 — deviation is computed and displayed.
 */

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
  return humanOf(raw, decimals) * usdPrice;
}

function humanOf(raw: bigint, decimals: number): number {
  if (decimals === 0) return Number(raw);
  const s = raw.toString().padStart(decimals + 1, "0");
  return Number(`${s.slice(0, -decimals)}.${s.slice(-decimals)}`);
}

/** Raw input amount for a USD sell size. */
export function rawForUsd(sizeUsd: number, usdPrice: number, decimals: number): bigint {
  const human = sizeUsd / usdPrice;
  return rawFromHuman(human, decimals);
}

function rawFromHuman(human: number, decimals: number): bigint {
  if (!Number.isFinite(human) || human < 0) throw new Error(`unsupported size: ${human}`);
  if (Number.isInteger(human) && human < Number.MAX_SAFE_INTEGER) {
    return BigInt(human) * 10n ** BigInt(decimals);
  }
  // significant-digit quantization bounds float division noise
  const sig = human.toPrecision(12);
  const [int, frac = ""] = sig.replace(/^\./, "0.").split(".");
  const need = decimals + 1;
  const fracDigits = frac.padEnd(need, "0").slice(0, need);
  const digits = `${int === "0" ? "" : int}${fracDigits}`;
  const keep = digits.slice(0, digits.length - 1);
  const roundUp = digits[digits.length - 1] >= "5";
  const value = BigInt(keep || "0");
  return roundUp ? value + 1n : value;
}
