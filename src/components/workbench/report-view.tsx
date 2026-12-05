"use client";

import { useState } from "react";
import type { AnalysisReport } from "@/lib/types";
import { SectionHeader, VerdictPill } from "@/components/ui/display";
import { ProvenanceBadge, SeverityPill } from "@/components/ui/badges";
import { formatUsd } from "@/lib/calc/amount";
import { HolderSection } from "./identity-section";
import { PROVENANCE_METHODS } from "@/components/method-notes";

export function ReportView({ report, reportId }: { report: AnalysisReport; reportId: string | null }) {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (what: "link" | "json") => {
    try {
      if (what === "json") {
        await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
        setCopied("Report JSON copied to clipboard");
      } else if (reportId) {
        await navigator.clipboard.writeText(`${window.location.origin}/analyze/${report.scenario.collateralMint}?report=${reportId}`);
        setCopied("Report link copied (expires with the server-side report TTL)");
      } else {
        setCopied("No share id for this report — use download instead");
        return;
      }
    } catch {
      setCopied("Clipboard unavailable — use the download button");
    } finally {
      setTimeout(() => setCopied(null), 2500);
    }
  };

  const download = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depthline-${report.scenario.collateralMint.slice(0, 6)}-${new Date(report.createdAt).toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section id="report">
      <SectionHeader
        index="04"
        title="Collateral assessment"
        subtitle="Deterministic findings assembled from the evidence above. No score, no LTV recommendation — read the evidence."
        right={
          <div className="no-print flex items-center gap-2">
            <button onClick={() => copy("link")} className="rounded border border-ink-600 px-2 py-1 text-[11px] text-paper-dim hover:border-amber/50 hover:text-amber">
              copy link
            </button>
            <button onClick={() => copy("json")} className="rounded border border-ink-600 px-2 py-1 text-[11px] text-paper-dim hover:border-amber/50 hover:text-amber">
              copy JSON
            </button>
            <button onClick={download} className="rounded border border-ink-600 px-2 py-1 text-[11px] text-paper-dim hover:border-amber/50 hover:text-amber">
              download
            </button>
          </div>
        }
      />
      {copied ? <p className="mt-2 text-xs text-amber">{copied}</p> : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-2">
          {report.findings.map((f) => (
            <div key={f.id} className="panel-inset px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SeverityPill severity={f.severity}>{f.severity}</SeverityPill>
                  <h4 className="text-[13px] font-medium text-paper">{f.title}</h4>
                </div>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-paper-dim">{f.body}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {f.evidence.map((e, i) => (
                  <span key={i} className="num flex items-center gap-1 rounded bg-ink-800 px-1.5 py-0.5 text-[10px] text-paper-mute">
                    {e.label}
                    {e.value ? <span className="text-paper-dim">: {e.value}</span> : null}
                    <ProvenanceBadge provenance={e.provenance} />
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <div className="panel px-4 py-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-medium tracking-[0.08em] text-paper-mute uppercase">verdict</h4>
              <VerdictPill verdict={report.verdict} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-paper-dim">{verdictText(report)}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
              <Row label="required liquidation" value={formatUsd(report.scenario.exposureUsd, 0)} />
              <Row
                label="observed capacity"
                value={report.capacity.maxObservedPassingUsd !== null ? formatUsd(report.capacity.maxObservedPassingUsd, 0) : "none"}
              />
              <Row
                label="uncovered"
                value={report.capacity.uncoveredUsd !== null && report.capacity.uncoveredUsd > 0 ? formatUsd(report.capacity.uncoveredUsd, 0) : "none"}
              />
              <Row label="constraint applied" value={`≤ ${report.scenario.impactConstraintPct}%`} />
            </div>
            <p className="mt-3 border-t border-ink-700 pt-2 text-[10px] leading-relaxed text-paper-mute">
              Quotes are snapshots taken at the timestamps in the ladder. This assessment reflects
              observed market structure at those moments — it cannot guarantee future liquidation
              outcomes, and it does not replace a protocol&apos;s oracle or liquidation engine.
            </p>
          </div>

          <HolderSection concentration={report.concentration} note={null} />

          <div className="panel px-4 py-4">
            <h4 className="text-xs font-medium tracking-[0.08em] text-paper-mute uppercase">data completeness</h4>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {report.dataCompleteness.present.map((p) => (
                <span key={p} className="num rounded border border-pass-dim px-1.5 py-0.5 text-[10px] text-pass/90">
                  {p}
                </span>
              ))}
              {report.dataCompleteness.missing.map((m) => (
                <span
                  key={m.key}
                  title={m.reason}
                  className="num rounded border border-fail-dim px-1.5 py-0.5 text-[10px] text-fail/90"
                >
                  {m.key} — unavailable
                </span>
              ))}
            </div>
            <div className="mt-3 space-y-1 border-t border-ink-700 pt-2">
              {PROVENANCE_METHODS.map((m) => (
                <p key={m.label} className="text-[10px] leading-relaxed text-paper-mute">
                  <span className="text-paper-dim">{m.label}:</span> {m.body}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function verdictText(r: AnalysisReport): string {
  switch (r.verdict) {
    case "capacity_sufficient":
      return `A sale of the full exposure was quoted within the constraint. Capacity is at least the exposure under current conditions.`;
    case "capacity_partial":
      return `Only part of the exposure could be sold within the constraint at tested sizes. The remainder would need staged execution or tighter parameters.`;
    case "capacity_insufficient":
      return `No tested size met the constraint. Under the configured assumptions, liquidation of this exposure is not executable at acceptable cost today.`;
    case "capacity_unknown":
      return `Every tested size passed, so capacity is at least the largest tested size — but the true maximum was not probed and is unknown.`;
    case "no_executable_route":
      return `Jupiter returned no executable route at any tested size. There is no observed liquidation path to the debt asset.`;
    case "insufficient_data":
      return `Quote attempts failed upstream — no capacity conclusion is possible from this run. Re-run when the engine is responsive.`;
  }
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-ink-800/60 pb-1">
      <span className="text-paper-mute">{label}</span>
      <span className="num text-paper">{value}</span>
    </div>
  );
}
{}
