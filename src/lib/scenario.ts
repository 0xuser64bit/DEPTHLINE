import type { Engine } from "./types";

/** The order lanes are quoted and drawn in: onchain DEX first, aggregated second. */
const ENGINE_ORDER: readonly Engine[] = ["onchain-dex", "aggregated-rfq"];

/** Distinct sizes, smallest first — the order a ladder is quoted in. */
export function normalizeLadder(sizes: readonly number[]): number[] {
  return [...new Set(sizes)].sort((a, b) => a - b);
}

/** Each enabled lane once, in the canonical primary-first order. */
export function orderEngines(engines: readonly Engine[]): Engine[] {
  return ENGINE_ORDER.filter((e) => engines.includes(e));
}
