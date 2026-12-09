"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisReport, Verdict } from "@/lib/types";
import { encodeReportFragment } from "@/lib/share";
import { ladderCsv } from "@/lib/export";
import { SectionHeader, VerdictPill, verdictLabel, verdictTone } from "@/components/ui/display";
import { ProvenanceBadge, SeverityPill } from "@/components/ui/badges";
import { formatUsd } from "@/lib/calc/amount";
import { HolderSection } from "./identity-section";
import { PROVENANCE_METHODS } from "@/components/method-notes";

/**
 * Station 04 — the assessment. The final reading leads: the verdict in the
 * display register, the capacity equation drawn as a bar — covered shelf,
 * uncovered remainder, untested beyond — then the deterministic findings
 * with their evidence. No score, no LTV recommendation: the reader makes
 * the call.
 */
export function ReportView({ report, reportId }: { report: AnalysisReport; reportId: string | null }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const copyLink = async () => {
    try {
      // Prefer a self-contained link: the report lives in the URL fragment,
      // which never expires with the server-side store.
      const base = `${window.location.origin}/analyze/${report.scenario.collateralMint}`;
      const fragment = await encodeReportFragment(report);
      if (fragment) {
        await navigator.clipboard.writeText(`${base}#${fragment}`);
        setCopied("Link copied — the full report travels in the URL and never expires.");
      } else if (reportId) {
        await navigator.clipboard.writeText(`${base}?report=${reportId}`);
        setCopied("Link copied (expires with the server report).");
      } else {
        setCopied("No link available — download the report instead.");
        return;
      }
    } catch {
      setCopied("Copy failed — use Download.");
    } finally {
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 3000);
    }
  };

  // Provider-supplied symbol → filename: keep it to a safe, short slug.
  const slug = (report.identity.token?.symbol ?? report.scenario.collateralMint.slice(0, 6))
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24) || "asset";
  const stamp = `${slug}-${new Date(report.createdAt).toISOString().slice(0, 10)}`;

  const saveBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking synchronously can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const download = () => {
    saveBlob(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), `depthline-${stamp}.json`);
  };

  /** Curators live in spreadsheets. Export the raw ladder as CSV. */
  const downloadCsv = () => {
    saveBlob(new Blob([ladderCsv(report)], { type: "text/csv;charset=utf-8" }), `depthline-ladder-${stamp}.csv`);
  };

  return (
    <section id="report" className="fade-up">
      <SectionHeader
        index="04"
        title="Collateral assessment"
        subtitle="Deterministic findings from the evidence above. No score. No LTV call. Read the evidence, make the decision."
        right={
          <div className="no-print flex items-center gap-1.5">
            <button
              type="button"
              onClick={copyLink}
              className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim transition-colors hover:border-signal/50 hover:text-signal"
            >
              copy link
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim transition-colors hover:border-signal/50 hover:text-signal"
            >
              print
            </button>
            <button
              type="button"
              onClick={download}
              className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim transition-colors hover:border-signal/50 hover:text-signal"
              title="Download full report (JSON)"
            >
              json ↓
            </button>
            <button
              type="button"
              onClick={downloadCsv}
              className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim transition-colors hover:border-signal/50 hover:text-signal"
              title="Download quote ladder (CSV)"
            >
              csv ↓
            </button>
          </div>
        }
      />
      {copied ? (
        <p role="status" className="mt-2 flex items-center gap-1.5 text-[11.5px] text-signal">
          <span aria-hidden="true" className="size-1.5 bg-signal" />
          {copied}
        </p>
      ) : null}

      <FinalReading report={report} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        {/* ---- findings ---------------------------------------------------- */}
        <div className="space-y-2">
          {report.findings.map((f) => (
            <article key={f.id} className="border border-rule">
              <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2">
                <SeverityPill severity={f.severity} />
                <h3 className="text-[13px] font-semibold tracking-tight text-ink">{f.title}</h3>
              </div>
              <p className="px-4 py-3 text-[12px] leading-relaxed text-ink-dim">{f.body}</p>
              <div className="flex flex-wrap gap-1.5 border-t border-rule px-4 py-2.5">
                {f.evidence.map((e, i) => (
                  <span key={i} className="num flex items-center gap-1.5 border border-rule bg-panel-2 px-1.5 py-0.5 text-[10px] text-ink-mute">
                    {e.label}
                    {e.value ? <span className="text-ink-dim">: {e.value}</span> : null}
                    <ProvenanceBadge provenance={e.provenance} />
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>

        {/* ---- concentration + completeness --------------------------------- */}
        <div className="space-y-4">
          <HolderSection concentration={report.concentration} note={null} />

          <div className="border border-rule">
            <div className="border-b border-rule px-4 py-2.5">
              <span className="label">data completeness</span>
            </div>
            <div className="p-4">
              <div className="flex flex-wrap gap-1.5">
                {report.dataCompleteness.present.map((p) => (
                  <span key={p} className="num border border-pass-dim px-1.5 py-0.5 text-[10px] text-pass/90">
                    {p}
                  </span>
                ))}
                {report.dataCompleteness.missing.map((m) => (
                  <span key={m.key} title={m.reason} className="num border border-fail-dim px-1.5 py-0.5 text-[10px] text-fail/90">
                    {m.key} — absent
                  </span>
                ))}
              </div>
              <div className="mt-3 space-y-1.5 border-t border-rule pt-3">
                {PROVENANCE_METHODS.map((m) => (
                  <div key={m.label} className="grid grid-cols-[80px_1fr] gap-2">
                    <span className="label pt-px">{m.label}</span>
                    <p className="text-[10.5px] leading-relaxed text-ink-mute">{m.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * FinalReading — the assessment's stamp. The verdict word in the display
 * register, the canonical sentence beneath it, and the capacity equation
 * drawn as a bar: covered shelf in the measurement lane, uncovered remainder
 * in the fail lane, untested range in the route lane. The judgment (word,
 * tone) and the measurement (bar) are kept separate on purpose.
 */
function FinalReading({ report }: { report: AnalysisReport }) {
  const { capacity, scenario, verdict } = report;
  const exposure = scenario.exposureUsd;
  const maxPass = capacity.maxObservedPassingUsd;
  const covered = maxPass !== null ? Math.min(maxPass, exposure) : 0;
  const coveredPct = exposure > 0 ? Math.min(100, (covered / exposure) * 100) : 0;
  const untested = verdict === "capacity_unknown";
  const word = verdictLabel(verdict);
  const tone = verdictTone(verdict);
  const toneClass = {
    pass: "text-pass",
    signal: "text-signal-bright",
    fail: "text-fail",
    neutral: "text-ink-dim",
  }[tone];

  const measurable = verdict === "capacity_sufficient" || verdict === "capacity_partial" || verdict === "capacity_unknown";

  return (
    <div className="ticked relative mt-4 border border-rule bg-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 border-b border-rule px-5 pt-4 pb-3">
        <div className="flex min-w-0 items-baseline gap-4">
          <span className="label shrink-0 text-signal">final reading</span>
          <span className={`display truncate text-[28px] ${toneClass}`}>{word}</span>
        </div>
        <VerdictPill verdict={verdict} size="sm" />
      </div>

      <div className="px-5 py-4">
        <p className="max-w-3xl text-[13px] leading-relaxed text-ink-dim">{verdictText(report)}</p>

        {measurable ? (
          <div className="mt-5">
            {/* the capacity equation, drawn */}
            <div className="flex h-3 items-stretch gap-px bg-rule" role="img" aria-label={barLabel(report)}>
              <div className="bg-signal/75" style={{ width: `${coveredPct}%` }} />
              {100 - coveredPct > 0 ? (
                <div className={untested ? "bg-route/50" : "bg-fail/60"} style={{ width: `${100 - coveredPct}%` }} />
              ) : null}
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <span className="num text-[11px] text-ink-dim">
                <span className="text-signal-bright">{formatUsd(covered, 0)}</span> covered of{" "}
                {formatUsd(exposure, 0)} exposure
              </span>
              {coveredPct < 100 ? (
                <span className={`num text-[11px] ${untested ? "text-route" : "text-fail"}`}>
                  {formatUsd(exposure - covered, 0)} {untested ? "untested beyond observed capacity" : "uncovered"}
                </span>
              ) : null}
              <span className="num text-[11px] text-ink-mute">constraint ≤ {scenario.impactConstraintPct}%</span>
            </div>
            {capacity.boundNote ? (
              <p className="num mt-3 border-l-2 border-signal-dim pl-3 text-[11px] leading-relaxed text-ink-mute">
                {capacity.boundNote}.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="num mt-3 border-l-2 border-signal-dim pl-3 text-[11px] leading-relaxed text-ink-mute">
            {verdict === "no_executable_route"
              ? "No routes were returned at any tested size — there is nothing to draw. Observed capacity: none."
              : verdict === "capacity_insufficient"
                ? "Every tested size breached your constraint — observed capacity: none at these settings. A larger cost limit or smaller exposure may clear; the ladder above shows each breach."
                : "Quote attempts failed upstream — capacity could not be measured. Re-run when the quote engine responds."}
          </p>
        )}
      </div>
    </div>
  );
}

function barLabel(r: AnalysisReport): string {
  const exposure = r.scenario.exposureUsd;
  const covered = r.capacity.maxObservedPassingUsd !== null ? Math.min(r.capacity.maxObservedPassingUsd, exposure) : 0;
  const untested = r.verdict === "capacity_unknown";
  return `${formatUsd(covered, 0)} covered of ${formatUsd(exposure, 0)} exposure, ${formatUsd(exposure - covered, 0)} ${
    untested ? "untested beyond observed capacity" : "uncovered"
  }, constraint ${r.scenario.impactConstraintPct}%`;
}

/**
 * PrintHeader — the artifact's masthead. A report pasted into a governance
 * memo needs to identify itself on paper: asset, scenario, timestamps, and the
 * standing non-endorsement. Hidden on screen; rendered by the workbench when a
 * report exists so it heads the printed page.
 */
export function PrintHeader({ report }: { report: AnalysisReport }) {
  const symbol = report.identity.token?.symbol ?? report.scenario.collateralMint.slice(0, 8);
  const mint = report.scenario.collateralMint;
  return (
    <div className="print-only mb-4 border-b border-rule-strong pb-3">
      <div className="flex items-baseline justify-between">
        <span className="text-[16px] font-semibold tracking-tight">DEPTHLINE — collateral preflight</span>
        <span className="num text-[10px]">report v{report.version}</span>
      </div>
      <div className="num mt-2 grid grid-cols-2 gap-x-8 gap-y-0.5 text-[10.5px]">
        <span>
          asset · {symbol} ({mint.slice(0, 6)}…{mint.slice(-6)})
        </span>
        <span>generated · {new Date(report.createdAt).toISOString()}</span>
        <span>exposure · ${report.scenario.exposureUsd.toLocaleString("en-US")}</span>
        <span>constraint · ≤ {report.scenario.impactConstraintPct}% execution cost</span>
        <span>verdict · {report.verdict}</span>
        <span>quotes · {report.capacity.rows.filter((r) => r.status === "quoted").length}/{report.capacity.rows.length} landed</span>
      </div>
      <p className="mt-2 text-[9.5px] leading-relaxed">
        Point-in-time quotes. Capacity bounded by sizes tested. Not an oracle, risk model, or recommendation.
      </p>
    </div>
  );
}

function verdictText(r: AnalysisReport & { verdict: Verdict }): string {
  switch (r.verdict) {
    case "capacity_sufficient":
      return `The full ${formatUsd(r.scenario.exposureUsd, 0)} exposure quoted within your constraint. Observed capacity covers it under current conditions.`;
    case "capacity_partial":
      return `Only part of the exposure sells within your constraint at tested sizes. The rest needs staged execution or tighter parameters.`;
    case "capacity_insufficient":
      return `No tested size met your constraint. At these settings, this exposure can’t be liquidated at acceptable cost today.`;
    case "capacity_unknown":
      return `Every tested size passed, so capacity is at least ${formatUsd(r.capacity.maxObservedPassingUsd ?? 0, 0)}. Your ${formatUsd(r.scenario.exposureUsd, 0)} exposure wasn’t fully probed, so coverage is unproven.`;
    case "no_executable_route":
      return `Jupiter found no executable route to the debt asset at any tested size. No liquidation path is currently observed.`;
    case "insufficient_data":
      return `Quote attempts failed upstream, so this run can’t size capacity. Re-run when the quote engine responds.`;
  }
}
