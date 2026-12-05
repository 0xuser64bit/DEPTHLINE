"use client";

import { useEffect, useState } from "react";
import type { AnalysisReport, QuoteRow, Scenario } from "@/lib/types";
import { SectionHeader, Stat, VerdictPill } from "@/components/ui/display";
import { Badge } from "@/components/ui/badges";
import { formatPct, formatUsd } from "@/lib/calc/amount";
import { freshnessLabel, QUOTE_STALE_MS } from "@/lib/calc/market";
import { CapacityChart } from "./capacity-chart";

export function LadderDisplay({
  rows,
  scenario,
  running,
  report,
}: {
  rows: QuoteRow[];
  /** scenario the displayed rows were quoted under (may lag the form) */
  scenario: Scenario;
  running: boolean;
  report: AnalysisReport | null;
}) {
  const capacity = report?.capacity ?? null;
  const empty = rows.length === 0 && !running;

  return (
    <section>
      <SectionHeader
        index="03"
        title="Executable liquidation capacity"
        subtitle="Each rung is a live quote at that sale size. Total execution cost = reference value − quoted output value, against sourced prices at quote time."
        right={
          report ? (
            <VerdictPill verdict={report.verdict} />
          ) : running ? (
            <Badge tone="amber">quoting…</Badge>
          ) : null
        }
      />

      {empty ? (
        <div className="panel mt-4 flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
          <p className="text-sm text-paper-dim">No quotes yet.</p>
          <p className="max-w-md text-xs text-paper-mute">
            Configure the scenario above and run the ladder. Sizes are quoted sequentially — the free
            Jupiter tier is rate-limited, so a full run takes tens of seconds. Rows appear as they land.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-[1.25fr_1fr]">
          <LadderTable rows={rows} scenario={scenario} />
          <div className="panel px-4 py-4">
            <CapacityChart
              rows={rows}
              scenario={scenario}
              maxObservedPassingUsd={capacity?.maxObservedPassingUsd ?? null}
            />
            {capacity ? (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat
                  label="observed capacity"
                  value={capacity.maxObservedPassingUsd !== null ? formatUsd(capacity.maxObservedPassingUsd, 0) : "none"}
                  unit="USD"
                  tone={capacity.maxObservedPassingUsd === null ? "fail" : "amber"}
                  title="largest tested sale within the constraint — quotes are snapshots"
                />
                <Stat
                  label="uncovered exposure"
                  value={capacity.uncoveredUsd !== null && capacity.uncoveredUsd > 0 ? formatUsd(capacity.uncoveredUsd, 0) : "none"}
                  unit="USD"
                  tone={capacity.uncoveredUsd && capacity.uncoveredUsd > 0 ? "fail" : "pass"}
                  title="exposure − largest passing size (based on tested sizes only)"
                />
                <Stat
                  label="cliff at"
                  value={capacity.cliffIndex !== null ? formatUsd(capacity.rows[capacity.cliffIndex].sizeUsd, 0) : "—"}
                  title="first tested size violating the constraint (non-monotonic aware)"
                />
                <Stat
                  label="quotes succeeded"
                  value={`${capacity.rows.filter((r) => r.status === "quoted").length}/${capacity.rows.length}`}
                />
              </div>
            ) : null}
            {capacity?.boundNote ? (
              <p className="num mt-3 border-t border-ink-700 pt-2 text-[11px] leading-relaxed text-paper-mute">
                {capacity.boundNote}.
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function LadderTable({
  rows,
  scenario,
}: {
  rows: QuoteRow[];
  scenario: Scenario;
}) {
  // ticking clock so staleness flags appear while a report sits open
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div
      className="panel scroll-thin overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label="Executable quote ladder results — scroll horizontally for all columns"
    >
      <table className="num w-full min-w-[640px] text-left text-[11.5px]">
        <thead>
          <tr className="border-b border-ink-700 text-[9.5px] tracking-[0.08em] text-paper-mute uppercase">
            <th className="px-3 py-2 font-medium">sale size</th>
            <th className="px-3 py-2 font-medium">lane</th>
            <th className="px-3 py-2 font-medium">ref value</th>
            <th className="px-3 py-2 font-medium">quoted out</th>
            <th className="px-3 py-2 font-medium">exec. cost</th>
            <th className="px-3 py-2 font-medium" title="Jupiter's own price-impact metric — provider-defined, displayed separately, never summed with execution cost">
              api impact
            </th>
            <th className="px-3 py-2 font-medium" title="minimum output under the configured slippage tolerance">
              worst case
            </th>
            <th className="px-3 py-2 font-medium">route</th>
            <th className="px-3 py-2 font-medium">vs constraint</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const pass = r.status === "quoted" && (r.shortfallPct ?? Infinity) <= scenario.impactConstraintPct;
            const lane = r.engine === "onchain-dex" ? "dex" : r.router && r.router !== "metis" ? `rfq·${r.router}` : "agg";
            return (
              <tr
                key={`${r.engine}-${r.sizeUsd}-${i}`}
                className={`border-b border-ink-800/60 ${pass ? "" : "bg-fail/5"}`}
              >
                <td
                  className="px-3 py-2 text-paper"
                  title={`quoted ${new Date(r.quoteAt).toLocaleTimeString()} · ${freshnessLabel(r.quoteAt, now)}`}
                >
                  {formatUsd(r.sizeUsd, 0)}
                  {now - r.quoteAt > QUOTE_STALE_MS ? (
                    <span className="ml-1 text-[9px] text-paper-mute">stale</span>
                  ) : null}
                </td>
                <td className="px-3 py-2">
                  <span className={r.engine === "onchain-dex" ? "text-amber" : "text-route"}>
                    {lane}
                  </span>
                </td>
                <td className="px-3 py-2 text-paper-dim">{r.referenceOutputUsd !== undefined ? formatUsd(r.referenceOutputUsd) : "—"}</td>
                <td className="px-3 py-2 text-paper-dim">{r.outputUsd !== undefined ? formatUsd(r.outputUsd) : "—"}</td>
                <td className={`px-3 py-2 ${pass ? "text-pass" : "text-fail"}`}>
                  {r.shortfallPct !== undefined ? formatPct(r.shortfallPct) : "—"}
                  {r.shortfallUsd !== undefined && Number.isFinite(r.shortfallUsd) ? (
                    <span className="ml-1 text-[9.5px] text-paper-mute">({formatUsd(r.shortfallUsd)})</span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-paper-mute" title="provider metric — separate concept from computed execution cost">
                  {r.apiPriceImpactPct != null ? formatPct(r.apiPriceImpactPct * 100) : "—"}
                </td>
                <td className="px-3 py-2 text-paper-mute">
                  {r.worstCaseUsd !== undefined ? formatUsd(r.worstCaseUsd) : "—"}
                </td>
                <td className="px-3 py-2 max-w-[200px]">
                  {r.status === "quoted" && r.legs?.length ? (
                    <span className="truncate text-paper-dim" title={r.legs.map((l) => `${l.label} ${l.percent}%`).join(" + ")}>
                      {r.legs.length} legs · {dedupe(r.legs.map((l) => l.label)).slice(0, 3).join(", ")}
                      {dedupe(r.legs.map((l) => l.label)).length > 3 ? "…" : ""}
                    </span>
                  ) : (
                    <span className="text-fail/80" title={r.error}>
                      {r.status === "failed" ? "failed" : "no route"}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {r.status !== "quoted" ? (
                    <span className="text-paper-mute">n/a</span>
                  ) : pass ? (
                    <Badge tone="pass">within</Badge>
                  ) : (
                    <Badge tone="fail">beyond</Badge>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function dedupe(a: string[]): string[] {
  return [...new Set(a)];
}
