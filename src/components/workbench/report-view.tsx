"use client";

import { useState } from "react";
import type { AnalysisReport } from "@/lib/types";
import { encodeReportFragment } from "@/lib/share";
import { SectionHeader, VerdictPill } from "@/components/ui/display";
import { ProvenanceBadge, SeverityPill } from "@/components/ui/badges";
import { formatUsd } from "@/lib/calc/amount";
import { HolderSection } from "./identity-section";
import { PROVENANCE_METHODS } from "@/components/method-notes";

/**
 * Station 04 — the assessment. Deterministic findings with their evidence.
 * No score, no LTV recommendation: the reader makes the call.
 */
export function ReportView({ report, reportId }: { report: AnalysisReport; reportId: string | null }) {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (what: "link" | "json") => {
    try {
      if (what === "json") {
        await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
        setCopied("Report JSON copied to clipboard");
        return;
      }
      // Prefer a self-contained link: the report lives in the URL fragment,
      // which never expires with the server-side store.
      const base = `${window.location.origin}/analyze/${report.scenario.collateralMint}`;
      const fragment = await encodeReportFragment(report);
      if (fragment) {
        await navigator.clipboard.writeText(`${base}#${fragment}`);
        setCopied("Self-contained link copied — it carries the report and does not expire");
      } else if (reportId) {
        await navigator.clipboard.writeText(`${base}?report=${reportId}`);
        setCopied("Report link copied (expires with the server-side report TTL)");
      } else {
        setCopied("No share id for this report — use download instead");
        return;
      }
    } catch {
      setCopied("Clipboard unavailable — use the download button");
    } finally {
      setTimeout(() => setCopied(null), 3000);
    }
  };

  const stamp = `${report.identity.token?.symbol ?? report.scenario.collateralMint.slice(0, 6)}-${new Date(report.createdAt).toISOString().slice(0, 10)}`;

  const download = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depthline-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Curators live in spreadsheets. Export the raw ladder as CSV. */
  const downloadCsv = () => {
    const header = [
      "sale_size_usd",
      "lane",
      "status",
      "reference_value_usd",
      "quoted_output_usd",
      "execution_cost_usd",
      "execution_cost_pct",
      "api_price_impact_pct",
      "worst_case_usd",
      "route_legs",
      "router",
      "quote_at_iso",
      "within_constraint",
    ];
    const rows = report.capacity.rows.map((r) => {
      const pass = r.status === "quoted" && (r.shortfallPct ?? Infinity) <= report.scenario.impactConstraintPct;
      return [
        r.sizeUsd,
        r.engine,
        r.status,
        num(r.referenceOutputUsd),
        num(r.outputUsd),
        num(r.shortfallUsd),
        num(r.shortfallPct),
        num(r.apiPriceImpactPct != null ? r.apiPriceImpactPct * 100 : undefined),
        num(r.worstCaseUsd),
        r.legs?.map((l) => `${l.label} ${l.percent}%`).join(" + ") ?? "",
        r.router ?? "",
        new Date(r.quoteAt).toISOString(),
        r.status === "quoted" ? String(pass) : "n/a",
      ];
    });
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depthline-ladder-${stamp}.csv`;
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
          <div className="no-print flex items-center gap-1.5">
            <button onClick={() => copy("link")} className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim hover:border-signal/50 hover:text-signal">
              copy link
            </button>
            <button onClick={() => copy("json")} className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim hover:border-signal/50 hover:text-signal">
              copy json
            </button>
            <button onClick={() => window.print()} className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim hover:border-signal/50 hover:text-signal">
              print
            </button>
            <button onClick={downloadCsv} className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim hover:border-signal/50 hover:text-signal">
              csv
            </button>
            <button onClick={download} className="label border border-rule-strong px-2 py-1 text-[10px] text-ink-dim hover:border-signal/50 hover:text-signal">
              json
            </button>
          </div>
        }
      />
      {copied ? (
        <p role="status" className="mt-2 flex items-center gap-1.5 text-[11.5px] text-signal">
          <span className="size-1.5 bg-signal" />
          {copied}
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        {/* ---- findings ---------------------------------------------------- */}
        <div className="space-y-2">
          {report.findings.map((f) => (
            <article key={f.id} className="border border-rule">
              <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2">
                <SeverityPill severity={f.severity} />
                <h3 className="text-[13px] font-medium text-ink">{f.title}</h3>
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

        {/* ---- verdict + completeness -------------------------------------- */}
        <div className="space-y-4">
          <div className="border border-rule">
            <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
              <span className="label">verdict</span>
              <VerdictPill verdict={report.verdict} size="sm" />
            </div>
            <div className="p-4">
              <p className="text-[12px] leading-relaxed text-ink-dim">{verdictText(report)}</p>
              <div className="mt-4 divide-y divide-rule border-y border-rule">
                <ReadingRow label="required liquidation" value={formatUsd(report.scenario.exposureUsd, 0)} />
                <ReadingRow
                  label="observed capacity"
                  value={report.capacity.maxObservedPassingUsd !== null ? formatUsd(report.capacity.maxObservedPassingUsd, 0) : "none"}
                />
                <ReadingRow
                  label="uncovered"
                  value={report.capacity.uncoveredUsd !== null && report.capacity.uncoveredUsd > 0 ? formatUsd(report.capacity.uncoveredUsd, 0) : "none"}
                  tone={report.capacity.uncoveredUsd && report.capacity.uncoveredUsd > 0 ? "fail" : "pass"}
                />
                <ReadingRow label="constraint applied" value={`≤ ${report.scenario.impactConstraintPct}%`} />
              </div>
              <p className="mt-3 text-[10.5px] leading-relaxed text-ink-mute">
                Quotes are snapshots taken at the timestamps in the ladder. This assessment reflects observed market
                structure at those moments — it cannot guarantee future liquidation outcomes, and it does not replace a
                protocol&apos;s oracle or liquidation engine.
              </p>
            </div>
          </div>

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
        <span className="text-[16px] font-medium tracking-tight">DEPTHLINE — collateral preflight</span>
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
        Point-in-time observations. Capacity claims are bounded by tested sizes. Not an oracle, not a risk model, not a
        recommendation.
      </p>
    </div>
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

function num(n: number | undefined): string {
  return n === undefined || !Number.isFinite(n) ? "" : String(n);
}

/** RFC-4180 cell: quote when the value contains a comma, quote, or newline. */
function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function ReadingRow({ label, value, tone }: { label: string; value: string; tone?: "pass" | "fail" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="label">{label}</span>
      <span className={`num text-right text-[12.5px] ${tone === "pass" ? "text-pass" : tone === "fail" ? "text-fail" : "text-ink"}`}>
        {value}
      </span>
    </div>
  );
}
