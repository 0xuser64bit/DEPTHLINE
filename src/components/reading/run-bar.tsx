"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { QuoteRow, Scenario } from "@/lib/types";
import { formatUsd } from "@/lib/calc/amount";
import { Button } from "@/components/ui/button";
import { StopIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * The run's rung plan, in the order the server sounds it: each size on
 * every lane, smallest first, so the bar fills left to right. Refinement
 * rungs the server bisected in around the cliff join the plan on the one
 * lane they were sounded on. Every rung sounded is a segment; the count
 * never lies.
 */
export function soundingPlan(scenario: Scenario, rows: QuoteRow[]) {
  const plan = scenario.ladderUsd.flatMap((size) => scenario.engines.map((engine) => ({ engine, size })));
  const planned = new Set(plan.map((p) => `${p.engine}:${p.size}`));
  for (const r of rows) {
    if (!planned.has(`${r.engine}:${r.sizeUsd}`)) {
      planned.add(`${r.engine}:${r.sizeUsd}`);
      plan.push({ engine: r.engine, size: r.sizeUsd });
    }
  }
  const lane = (e: QuoteRow["engine"]) => scenario.engines.indexOf(e);
  return plan.sort((a, b) => a.size - b.size || lane(a.engine) - lane(b.engine));
}

/**
 * The sounding in progress, held at the foot of the screen wherever the
 * reader scrolls: one segment per rung (filled as its quote lands — ink
 * within the limit, magenta beyond it or failed), the count, the clock, and
 * Stop. A run takes tens of seconds; the instrument never works out of
 * sight. It floats over the page rather than sitting in it, so neither the
 * run starting nor the reading landing moves a line of the page.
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
  // Starting a run disables the control that started it (the Run button,
  // or a field submitted with Enter), which drops keyboard focus to the
  // page. Hand it to Stop, the one control a run has; when the run ends and
  // Stop goes, hand it on to the reading's heading, so the next Tab
  // continues from the answer rather than from the top of the page.
  const stopRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest("form")) stopRef.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.getElementById("reading-h")?.focus({ preventScroll: true });
      });
    };
  }, []);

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
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-5">
      <div className="rise pointer-events-auto mx-auto max-w-2xl rounded-lg border border-line-2 bg-sheet px-4 py-2.5 shadow-overlay sm:px-5">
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
          <Button ref={stopRef} size="sm" variant="ghost" onClick={onStop} className="-my-1 -mr-2 text-ink-2">
            <StopIcon />
            Stop
          </Button>
        </div>
      </div>
    </div>
  );
}
