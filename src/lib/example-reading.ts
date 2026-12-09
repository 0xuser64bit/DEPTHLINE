import type { QuoteRow } from "@/lib/types";

/**
 * An illustrative reading for the landing and method pages — clearly labelled
 * as an example wherever it appears. It is shaped like a real mid-cap sound:
 * a shelf that deepens slowly, a refinement pair bisected around the break,
 * and a cliff past the limit. Never presented as live data.
 */
export const EXAMPLE_SCENARIO = {
  ladderUsd: [1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000],
  exposureUsd: 250_000,
  impactConstraintPct: 5,
  engines: ["onchain-dex" as const],
};

const POINTS: [number, number][] = [
  [1_000, 0.31],
  [2_500, 0.4],
  [5_000, 0.58],
  [10_000, 0.94],
  [25_000, 1.66],
  [50_000, 2.48],
  [100_000, 3.71],
  [140_000, 4.62],
  [175_000, 5.9],
  [250_000, 10.4],
];

export const EXAMPLE_ROWS: QuoteRow[] = POINTS.map(([sizeUsd, shortfallPct], i) => ({
  sizeUsd,
  engine: "onchain-dex",
  status: "quoted",
  shortfallPct,
  shortfallUsd: (sizeUsd * shortfallPct) / 100,
  referenceOutputUsd: sizeUsd,
  outputUsd: sizeUsd * (1 - shortfallPct / 100),
  quoteAt: i,
}));

export const EXAMPLE_CAPACITY = 140_000;
export const EXAMPLE_CLIFF = 175_000;
