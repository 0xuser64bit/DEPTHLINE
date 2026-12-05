/**
 * Capacity estimation (docs/CALCULATIONS.md §4) — bounded, observed-only.
 * Never extrapolates beyond quoted sizes.
 */
import type { CapacityResult, QuoteRow } from "@/lib/types";

/**
 * Derive capacity from quote rows (one engine's rows are combined here —
 * the engine lane is part of each row and surfaced in the report).
 */
export function buildCapacity(
  rows: QuoteRow[],
  exposureUsd: number,
  impactConstraintPct: number,
): CapacityResult {
  const ordered = [...rows].sort((a, b) => a.sizeUsd - b.sizeUsd);
  let cliffIndex: number | null = null;
  let maxObservedPassingUsd: number | null = null;

  for (let i = 0; i < ordered.length; i++) {
    const r = ordered[i];
    const passes = r.status === "quoted" && r.shortfallPct !== undefined && r.shortfallPct <= impactConstraintPct;
    if (passes) {
      maxObservedPassingUsd = Math.max(maxObservedPassingUsd ?? 0, r.sizeUsd);
    } else if (cliffIndex === null) {
      cliffIndex = i;
    }
  }

  const uncoveredUsd = maxObservedPassingUsd === null ? null : Math.max(0, exposureUsd - maxObservedPassingUsd);

  const passes = (r: QuoteRow) =>
    r.status === "quoted" && r.shortfallPct !== undefined && r.shortfallPct <= impactConstraintPct;

  let boundNote: string | null = null;
  if (ordered.length > 0) {
    const largestSize = ordered[ordered.length - 1].sizeUsd;
    // Any lane passing at the largest tested size counts (rows are
    // per-engine; reading only the last row made this engine-order luck).
    const largestPasses = ordered.some((r) => r.sizeUsd === largestSize && passes(r));
    const allPass = ordered.every(passes);
    if (largestPasses && allPass) {
      boundNote = `all tested sizes up to ${fmt(largestSize)} passed the ${impactConstraintPct}% constraint — capacity is at least this large; the true maximum was not tested and is unknown`;
    } else if (largestPasses) {
      boundNote = `the largest tested size ${fmt(largestSize)} passed the ${impactConstraintPct}% constraint, but some smaller sizes did not — routing is non-monotonic at these sizes; capacity is at least ${fmt(largestSize)} and the true maximum was not tested and is unknown`;
    }
  }
  if (maxObservedPassingUsd !== null && cliffIndex !== null && !boundNote) {
    const cliffSize = ordered[cliffIndex].sizeUsd;
    boundNote =
      cliffSize > maxObservedPassingUsd
        ? `largest passing size ${fmt(maxObservedPassingUsd)}; sizes beyond ${fmt(maxObservedPassingUsd)} first violated the ${impactConstraintPct}% constraint at ${fmt(cliffSize)}`
        : `smaller size ${fmt(cliffSize)} violated the ${impactConstraintPct}% constraint while ${fmt(maxObservedPassingUsd)} passed — routing is non-monotonic at these sizes`;
  }

  return {
    rows: ordered,
    maxObservedPassingUsd,
    cliffIndex,
    uncoveredUsd,
    boundNote,
  };
}

/** Geometric midpoints between the last pass and first fail (shortfall scales
 * roughly with size). Returns ascending refinement targets. */
export function refinementTargets(
  lastPassUsd: number,
  firstFailUsd: number,
  maxCount = 3,
): number[] {
  if (!(firstFailUsd > lastPassUsd) || lastPassUsd <= 0) return [];
  const lo = Math.log(lastPassUsd);
  const hi = Math.log(firstFailUsd);
  const out: number[] = [];
  for (let i = 1; i <= maxCount; i++) {
    const mid = Math.exp(lo + ((hi - lo) * i) / (maxCount + 1));
    const rounded = roundSig(mid, 3);
    // avoid duplicates / duplicates of existing ladder sizes
    if (rounded > lastPassUsd && rounded < firstFailUsd && !out.includes(rounded)) out.push(rounded);
  }
  return out;
}

export function roundSig(n: number, sig: number): number {
  if (n === 0) return 0;
  const m = Math.pow(10, sig - Math.floor(Math.log10(Math.abs(n))) - 1);
  return Math.round(n * m) / m;
}

/** Default ladder generation — sizes informative for the observable liquidity. */
export function defaultLadder(totalReserveUsd: number | null): number[] {
  const base = [100, 500, 1000, 5000, 10_000, 25_000, 50_000, 100_000];
  if (totalReserveUsd === null) return base;
  // sizes far beyond observable reserves are uninformative; cap the ladder at
  // 4× reserves for thin books, 20× for healthy ones — plus at least one size
  // beyond the cap to demonstrate the failure behavior.
  const cap = totalReserveUsd < 50_000 ? totalReserveUsd * 4 : totalReserveUsd * 20;
  const trimmed = base.filter((s) => s <= cap);
  if (trimmed.length < 3) {
    // micro-liquidity: small ladder; largest size deliberately exceeds reserve
    return [1, 10, 100].filter((s) => s <= Math.max(cap, 100));
  }
  const beyond = base.filter((s) => s > cap).slice(0, 1);
  return [...trimmed, ...beyond];
}

export function fmt(n: number): string {
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

{}
