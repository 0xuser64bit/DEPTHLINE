/**
 * Curated preflight samples — three liquidity regimes, chosen so a first-time
 * visitor can see the whole decision surface quickly: a deep multi-venue book,
 * a mid-tier single-venue skew, and a long-tail thin book that breaks early.
 */
/**
 * Scenario presets — the constraints real venues publish, expressed as
 * one-click starting points. They set the exposure and the execution-cost
 * constraint the admission question is usually asked under. Ladder and lanes
 * stay the user's; a preset is a starting point, never a recommendation.
 */
export const SCENARIO_PRESETS = [
  {
    id: "default",
    label: "Standard preflight",
    note: "$50k exposure · ≤5% cost",
    exposureUsd: 50_000,
    impactConstraintPct: 5,
  },
  {
    id: "conservative",
    label: "Conservative listing",
    note: "$500k exposure · ≤2% cost",
    exposureUsd: 500_000,
    impactConstraintPct: 2,
  },
  {
    id: "liquidator",
    label: "Liquidator window",
    note: "$250k exposure · ≤3% cost",
    exposureUsd: 250_000,
    impactConstraintPct: 3,
  },
  {
    id: "longtail",
    label: "Long-tail probe",
    note: "$25k exposure · ≤5% cost",
    exposureUsd: 25_000,
    impactConstraintPct: 5,
  },
] as const;

export type ScenarioPreset = (typeof SCENARIO_PRESETS)[number];

export const SAMPLES = [
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", note: "deep, multi-venue" },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", note: "mid-tier, single-venue skew" },
  { mint: "74SBV4zDXxTRgv1pEMoECskKBkZHc2yGPnc7GYVepump", symbol: "swarms", note: "long-tail, thin book" },
] as const;
