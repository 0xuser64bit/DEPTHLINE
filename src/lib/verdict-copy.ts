import type { Verdict } from "@/lib/types";
import { formatPct, formatUsd } from "@/lib/calc/amount";

export type VerdictTone = "cover" | "caution" | "hazard" | "neutral";

export const VERDICT_META: Record<Verdict, { label: string; tone: VerdictTone }> = {
  capacity_sufficient: { label: "Covered", tone: "cover" },
  capacity_partial: { label: "Partial cover", tone: "caution" },
  // Reached only when the largest tested size passed but sits below the
  // exposure: capacity is at least that size, coverage is unproven.
  capacity_unknown: { label: "Untested beyond", tone: "caution" },
  capacity_insufficient: { label: "Not covered", tone: "hazard" },
  no_executable_route: { label: "No route", tone: "hazard" },
  insufficient_data: { label: "Not measured", tone: "neutral" },
};

/**
 * The reading in one sentence, then one line of why. Deterministic templates
 * only — the same inputs always produce the same words.
 */
export function verdictCopy(input: {
  verdict: Verdict;
  exposureUsd: number;
  limitPct: number;
  capacityUsd: number | null;
  cliffUsd: number | null;
  debtSymbol: string;
  smallest?: { sizeUsd: number; costPct: number } | null;
}): { headline: string; detail: string } {
  const exp = formatUsd(input.exposureUsd, 0);
  const cap = input.capacityUsd !== null ? formatUsd(input.capacityUsd, 0) : null;
  const lim = `${input.limitPct}%`;
  switch (input.verdict) {
    case "capacity_sufficient":
      return {
        headline: `All ${exp} sells within your ${lim} limit.`,
        detail: cap
          ? `Observed capacity reaches ${cap}${input.cliffUsd ? `, and the market breaks at ${formatUsd(input.cliffUsd, 0)}` : ""}. Quotes are a snapshot of current conditions.`
          : "Quotes are a snapshot of current conditions.",
      };
    case "capacity_partial": {
      const uncovered = input.capacityUsd !== null ? formatUsd(Math.max(0, input.exposureUsd - input.capacityUsd), 0) : "the rest";
      return {
        headline: `Only ${cap ?? "part"} of ${exp} sells within your ${lim} limit.`,
        detail: `${input.cliffUsd ? `The market breaks at ${formatUsd(input.cliffUsd, 0)}. ` : ""}The remaining ${uncovered} would need staged execution or a looser limit.`,
      };
    }
    case "capacity_unknown":
      return {
        headline: `At least ${cap} sells within ${lim}, but ${exp} was never tested.`,
        detail: `Every size sounded passed, so capacity is higher than ${cap} by an amount nobody measured. Sound up to ${exp} to prove coverage.`,
      };
    case "capacity_insufficient":
      return {
        headline: `No tested sale clears your ${lim} limit.`,
        detail: input.smallest
          ? `Even the smallest size, ${formatUsd(input.smallest.sizeUsd, 0)}, cost ${formatPct(input.smallest.costPct)}. At these settings this exposure can’t be liquidated at acceptable cost.`
          : "At these settings this exposure can’t be liquidated at acceptable cost.",
      };
    case "no_executable_route":
      return {
        headline: `No route to ${input.debtSymbol} at any tested size.`,
        detail: "Jupiter found no executable path. Listed today, this collateral would have no observed way to liquidate.",
      };
    case "insufficient_data":
      return {
        headline: "Quotes failed, so capacity couldn’t be measured.",
        detail: "The quote engine didn’t answer for enough sizes. Run the preflight again when it recovers.",
      };
  }
}
