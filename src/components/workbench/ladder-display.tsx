"use client";

import { useEffect, useState } from "react";
import type { AnalysisReport, CapacityResult, QuoteRow, Scenario } from "@/lib/types";
import { SectionHeader, VerdictPill } from "@/components/ui/display";
import { Badge } from "@/components/ui/badges";
import { formatPct, formatUsd } from "@/lib/calc/amount";
import { freshnessLabel, QUOTE_STALE_MS } from "@/lib/calc/market";
import { CapacityChart } from "./capacity-chart";

/**
 * Station 03 — the readings. The depth profile leads; the quote ladder is the
 * raw evidence beneath it; the capacity summary is the headline number.
 */
export function LadderDisplay({
  rows,
  scenario,
  running,
  report,
  streamCapacity,
}: {
  rows: QuoteRow[];
  scenario: Scenario;
  running: boolean;
  report: AnalysisReport | null;
  /** Latest capacity event from the live stream, so the summary appears
   *  while the run finishes instead of only after the report is assembled. */
  streamCapacity: CapacityResult | null;
}) {
  const capacity = report?.capacity ?? streamCapacity;
  const empty = rows.length === 0 && !running;

  return (
    <section>
      <SectionHeader
        index="03"
        title="Executable liquidation capacity"
        subtitle="Live quotes at each sale size. Execution cost = reference value − quoted output, priced at quote time."
        right={report ? <VerdictPill verdict={report.verdict} /> : running ? <Badge tone="signal">quoting…</Badge> : null}
      />

      {empty ? (
        <div className="mt-4 flex flex-col items-center justify-center gap-3 border border-dashed border-rule-strong px-6 py-16 text-center">
          <DepthPlaceholder />
          <p className="text-[13px] text-ink-dim">No quotes yet.</p>
          <p className="max-w-md text-[11.5px] leading-relaxed text-ink-mute">
            Set your scenario above and run the ladder. Quotes stream in as they land — on the free Jupiter tier
            a full run takes tens of seconds.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* depth profile — the signature reading */}
          {running && !rows.some((r) => r.status === "quoted") ? (
            <div className="border border-rule p-4">
              <ChartSkeleton />
            </div>
          ) : rows.some((r) => r.status === "quoted") ? (
            <div className="border border-rule p-4">
              <CapacityChart
                rows={rows}
                scenario={scenario}
                maxObservedPassingUsd={capacity?.maxObservedPassingUsd ?? null}
              />
            </div>
          ) : null}

          {/* capacity summary */}
          {capacity ? (
            <div className="grid grid-cols-2 gap-px border border-rule bg-rule sm:grid-cols-4">
              <SummaryCell
                label="observed capacity"
                value={capacity.maxObservedPassingUsd !== null ? formatUsd(capacity.maxObservedPassingUsd, 0) : "none"}
                tone={capacity.maxObservedPassingUsd === null ? "fail" : "signal"}
              />
              <SummaryCell
                label="uncovered exposure"
                value={capacity.uncoveredUsd !== null && capacity.uncoveredUsd > 0 ? formatUsd(capacity.uncoveredUsd, 0) : "none"}
                tone={capacity.uncoveredUsd && capacity.uncoveredUsd > 0 ? "fail" : "pass"}
              />
              <SummaryCell
                label="cliff at"
                value={capacity.cliffIndex !== null ? formatUsd(capacity.rows[capacity.cliffIndex].sizeUsd, 0) : "—"}
              />
              <SummaryCell
                label="quotes landed"
                value={`${capacity.rows.filter((r) => r.status === "quoted").length}/${capacity.rows.length}`}
              />
            </div>
          ) : null}

          {capacity?.boundNote ? (
            <p className="num border-l-2 border-signal-dim pl-3 text-[11px] leading-relaxed text-ink-dim">
              {capacity.boundNote}.
            </p>
          ) : null}

          <LadderTable rows={rows} scenario={scenario} />
        </div>
      )}
    </section>
  );
}

function SummaryCell({ label, value, tone }: { label: string; value: string; tone?: "pass" | "fail" | "signal" }) {
  const cls = tone === "pass" ? "text-pass" : tone === "fail" ? "text-fail" : tone === "signal" ? "text-signal-bright" : "text-ink";
  return (
    <div className="bg-canvas p-3.5">
      <span className="label">{label}</span>
      <div className={`num mt-1.5 text-[16px] font-medium ${cls}`}>{value}</div>
    </div>
  );
}

function LadderTable({ rows, scenario }: { rows: QuoteRow[]; scenario: Scenario }) {
  const [now, setNow] = useState(() => Date.now());
  const hasRows = rows.length > 0;
  useEffect(() => {
    if (!hasRows) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [hasRows]);
  return (
    <div
      className="ladder-scroll scroll-thin overflow-x-auto border border-rule"
      tabIndex={0}
      role="region"
      aria-label="Executable quote ladder — scroll horizontally for all columns"
    >
      {/* Fixed layout: streaming rows must never resize columns under the reader. */}
      <table className="ladder-table num w-full min-w-[960px] table-fixed text-left text-[11.5px]">
        <caption className="sr-only">Executable quote ladder, one row per sale size and lane</caption>
        <thead>
          <tr className="border-b border-rule-strong">
            {COLUMNS.map((c) => (
              <th key={c.h} scope="col" title={c.title} className={`label px-3 py-2 font-medium ${c.w}`}>
                {c.h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pass = r.status === "quoted" && (r.shortfallPct ?? Infinity) <= scenario.impactConstraintPct;
            const lane = r.engine === "onchain-dex" ? "dex" : r.router && r.router !== "metis" ? `rfq·${r.router}` : "agg";
            return (
              <tr key={`${r.engine}-${r.sizeUsd}-${r.quoteAt}`} className={`border-b border-rule/70 ${pass ? "" : r.status === "quoted" ? "bg-fail/5" : ""}`}>
                <td className="px-3 py-2 text-ink" title={`Quoted ${new Date(r.quoteAt).toLocaleTimeString()} · ${freshnessLabel(r.quoteAt, now)}`}>
                  {formatUsd(r.sizeUsd, 0)}
                  {/* fixed slot: the stale marker appears after 2m and must not move the table */}
                  <span className="ml-1 inline-block w-[22px] text-[9px] text-ink-faint">
                    {now - r.quoteAt > QUOTE_STALE_MS ? "stale" : ""}
                  </span>
                </td>
                <td className="px-3 py-2">
                  <span className={r.engine === "onchain-dex" ? "text-signal" : "text-route"}>{lane}</span>
                </td>
                <td className="px-3 py-2 text-ink-dim">{r.referenceOutputUsd !== undefined ? formatUsd(r.referenceOutputUsd) : "—"}</td>
                <td className="px-3 py-2 text-ink-dim">{r.outputUsd !== undefined ? formatUsd(r.outputUsd) : "—"}</td>
                <td className={`px-3 py-2 ${r.status !== "quoted" ? "text-ink-faint" : pass ? "text-pass" : "text-fail"}`}>
                  {r.shortfallPct !== undefined ? formatPct(r.shortfallPct) : "—"}
                  {r.shortfallUsd !== undefined && Number.isFinite(r.shortfallUsd) ? (
                    <span className="ml-1 text-[9.5px] text-ink-mute">({formatUsd(r.shortfallUsd)})</span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-ink-mute" title="Provider metric — separate from computed execution cost">
                  {r.apiPriceImpactPct != null ? formatPct(r.apiPriceImpactPct * 100) : "—"}
                </td>
                <td className="px-3 py-2 text-ink-mute">{r.worstCaseUsd !== undefined ? formatUsd(r.worstCaseUsd) : "—"}</td>
                <td className="max-w-[190px] px-3 py-2">
                  {r.status === "quoted" && r.legs?.length ? (
                    <span className="truncate text-ink-dim" title={r.legs.map((l) => `${l.label} ${l.percent}%`).join(" + ")}>
                      {r.legs.length} legs · {dedupe(r.legs.map((l) => l.label)).slice(0, 3).join(", ")}
                      {dedupe(r.legs.map((l) => l.label)).length > 3 ? "…" : ""}
                    </span>
                  ) : (
                    <span className="text-fail" title={r.error}>
                      {r.status === "failed" ? "failed" : "no route"}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {r.status !== "quoted" ? (
                    <span className="text-ink-faint">n/a</span>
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

/** Column widths are part of the table contract (fixed layout, no jitter). */
const COLUMNS: { h: string; w: string; title?: string }[] = [
  { h: "sale size", w: "w-[124px]" },
  { h: "lane", w: "w-[64px]" },
  { h: "ref value", w: "w-[90px]" },
  { h: "quoted out", w: "w-[90px]" },
  { h: "exec. cost", w: "w-[168px]" },
  { h: "api impact", w: "w-[88px]", title: "Jupiter’s own metric — shown separately, never added to execution cost" },
  { h: "worst case", w: "w-[94px]", title: "Minimum output allowed by your slippage setting" },
  { h: "route", w: "" },
  { h: "vs constraint", w: "w-[94px]" },
];

/** Reserves the chart’s height while the first quote is in flight. */
function ChartSkeleton() {
  return (
    <div role="status" aria-label="Waiting for the first quote" className="animate-pulse">
      <div className="flex items-center justify-between pb-1.5">
        <span className="label">depth profile · cost vs sale size</span>
        <span className="num text-[10px] text-ink-faint">awaiting quotes…</span>
      </div>
      <div className="relative h-[220px] border border-rule bg-well sm:h-[300px]">
        {[20, 40, 60, 80].map((p) => (
          <div key={p} className="absolute right-0 left-0 border-t border-rule" style={{ top: `${p}%` }} />
        ))}
      </div>
    </div>
  );
}

function DepthPlaceholder() {
  return (
    <svg viewBox="0 0 160 44" className="w-40 text-rule-strong" fill="none" aria-hidden="true">
      <path d="M0 12h70l14 20 12 8h64" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
      <line x1="0" x2="160" y1="24" y2="24" stroke="#6b4f1f" strokeWidth="1" strokeDasharray="5 4" />
    </svg>
  );
}
