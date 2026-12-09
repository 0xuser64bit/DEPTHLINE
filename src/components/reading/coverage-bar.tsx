import { cn } from "@/lib/cn";
import { formatUsd } from "@/lib/calc/amount";

/**
 * CoverageBar — the capacity equation drawn: the part of the exposure the
 * market absorbed within the limit, and the remainder. When coverage is
 * unproven (every tested size passed, exposure not reached) the remainder is
 * drawn as unsounded, not as a failure.
 */
export function CoverageBar({
  exposureUsd,
  capacityUsd,
  untested,
  className,
}: {
  exposureUsd: number;
  capacityUsd: number | null;
  untested: boolean;
  className?: string;
}) {
  const covered = capacityUsd !== null ? Math.min(capacityUsd, exposureUsd) : 0;
  const pct = exposureUsd > 0 ? Math.max(0, Math.min(100, (covered / exposureUsd) * 100)) : 0;
  const rest = exposureUsd - covered;
  return (
    <div className={className}>
      <div
        role="img"
        aria-label={`${formatUsd(covered, 0)} of ${formatUsd(exposureUsd, 0)} covered${
          rest > 0 ? `, ${formatUsd(rest, 0)} ${untested ? "untested" : "uncovered"}` : ""
        }`}
        className="flex h-3 w-full overflow-hidden rounded-full bg-sheet-2 ring-1 ring-line ring-inset"
      >
        {pct > 0 ? <div className="h-full bg-sea" style={{ width: `${pct}%` }} /> : null}
        {pct < 100 ? (
          <div className={cn("h-full flex-1", untested ? "hatch" : "hatch-hazard bg-hazard-wash")} />
        ) : null}
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
        <span className="flex items-center gap-2 text-ink-2">
          <span aria-hidden="true" className="size-2 rounded-full bg-sea" />
          <span>
            <span className="font-semibold text-ink tnum">{formatUsd(covered, 0)}</span> covered
          </span>
        </span>
        {rest > 0 ? (
          <span className="flex items-center gap-2 text-ink-2">
            <span aria-hidden="true" className={cn("size-2 rounded-full", untested ? "bg-ink-4" : "bg-hazard")} />
            <span>
              <span className={cn("font-semibold tnum", untested ? "text-ink" : "text-hazard")}>{formatUsd(rest, 0)}</span>{" "}
              {untested ? "untested" : "uncovered"}
            </span>
          </span>
        ) : null}
        <span className="text-ink-3">of {formatUsd(exposureUsd, 0)} exposure</span>
      </div>
    </div>
  );
}
