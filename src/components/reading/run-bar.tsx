"use client";

import { useEffect, useMemo, useState } from "react";
import type { QuoteRow, Scenario } from "@/lib/types";
import { formatUsd } from "@/lib/calc/amount";
import { Button } from "@/components/ui/button";
import { StopIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * The run's rung plan: the configured ladder per lane, plus any refinement
 * rungs the server bisected in around the cliff. Every rung sounded is a
 * segment; the count never lies.
 */
export function soundingPlan(scenario: Scenario, rows: QuoteRow[]) {
  const configured = scenario.ladderUsd;
  const extra = rows.map((r) => r.sizeUsd).filter((s) => !configured.includes(s));
  const sizes = [...new Set([...configured, ...extra])].sort((a, b) => a - b);
  return scenario.engines.flatMap((e) => sizes.map((s) => ({ engine: e, size: s })));
}

/**
 * The sounding in progress, pinned to the top edge while the reader scrolls:
 * one segment per rung (filled as its quote lands — ink within the limit,
 * magenta beyond it or failed), the count, the clock, and Stop. A run takes
 * tens of seconds; the instrument never works out of sight.
 */
export function RunBar({
  rows,
  scenario,
  startedAt,
  onStop,
}: {
  rows: QuoteRow[];
  scenario: Scenario;
  startedAt: number | null;
  onStop: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (startedAt == null) return;
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  const plan = useMemo(() => soundingPlan(scenario, rows), [scenario, rows]);
  const landed = useMemo(() => {
    const m = new Map<string, QuoteRow>();
    for (const r of rows) m.set(`${r.engine}:${r.sizeUsd}`, r);
    return m;
  }, [rows]);
  const n = rows.length;
  const refining = n > scenario.ladderUsd.length * scenario.engines.length;

  return (
    <div className="no-print sticky top-2 z-30 rounded-lg border border-line bg-sheet px-4 py-2.5 shadow-overlay sm:px-5">
      <span role="status" className="sr-only">
        {`Sounding: ${n} of ${plan.length} quotes in${refining ? ", refining the cliff" : ""}`}
      </span>
      <div aria-hidden="true" className="flex items-center gap-3 sm:gap-4">
        <span className="relative flex size-2.5 shrink-0">
          <span className="absolute inset-0 animate-ping rounded-full bg-sea/60 motion-reduce:hidden" />
          <span className="relative size-2.5 rounded-full bg-sea" />
        </span>
        <span className="shrink-0 text-sm font-medium text-ink">
          Sounding <span className="tnum">{n}</span> of <span className="tnum">{plan.length}</span>
        </span>
        <span className="hidden min-w-0 flex-1 truncate text-sm text-ink-3 sm:block">
          {refining ? "Bisecting to pin the cliff" : "Live quotes land on the profile as they arrive"}
        </span>
        <span className="ml-auto shrink-0 text-sm text-ink-3 tnum">
          {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div aria-hidden="true" className="flex min-w-0 flex-1 gap-0.5">
          {plan.map((p) => {
            const r = landed.get(`${p.engine}:${p.size}`);
            const over =
              r && (r.status !== "quoted" || (r.shortfallPct !== undefined && r.shortfallPct > scenario.impactConstraintPct));
            return (
              <span
                key={`${p.engine}:${p.size}`}
                title={`${formatUsd(p.size, 0)}${scenario.engines.length > 1 ? (p.engine === "onchain-dex" ? ", onchain" : ", aggregated") : ""}`}
                className={cn(
                  "h-1.5 min-w-1 flex-1 rounded-full transition-colors duration-300",
                  !r ? "bg-ink/10" : over ? "bg-hazard" : "bg-ink",
                )}
              />
            );
          })}
        </div>
        <Button size="sm" variant="ghost" onClick={onStop} className="-my-1 -mr-2 text-ink-2">
          <StopIcon />
          Stop
        </Button>
      </div>
    </div>
  );
}
