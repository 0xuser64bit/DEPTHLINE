import type { AnalysisReport } from "@/lib/types";
import { formatUsd } from "@/lib/calc/amount";
import { VERDICT_META } from "@/lib/verdict-copy";
import { DepthMark } from "@/components/brand";
import { debtLabel, soundingsReadout } from "./verdict";

/**
 * The printed reading's masthead. A reading pasted into a governance memo
 * has to identify itself on paper: asset, question, time, verdict, and the
 * standing statement of what it is not. Hidden on screen.
 */
export function PrintHeader({ report }: { report: AnalysisReport }) {
  const symbol = report.identity.token?.symbol ?? "Unnamed token";
  const mint = report.scenario.collateralMint;
  const soundings = soundingsReadout(report.capacity.rows, report.scenario);
  return (
    <div className="print-only mb-6 border-b border-line-2 pb-4">
      <div className="flex items-center justify-between gap-6">
        <span className="flex items-center gap-2 text-base font-semibold">
          <DepthMark />
          Depthline collateral preflight
        </span>
        <span className="text-xs tnum">Reading format v{report.version}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-xs">
        <Row term="Asset" value={`${symbol} (${mint})`} />
        <Row term="Taken" value={new Date(report.createdAt).toISOString().replace("T", " ").slice(0, 19) + " UTC"} />
        <Row
          term="Question"
          value={`${formatUsd(report.scenario.exposureUsd, 0)} into ${debtLabel(report.scenario.debtMint)} at no more than ${report.scenario.impactConstraintPct}% execution cost`}
        />
        <Row term="Verdict" value={VERDICT_META[report.verdict].label} />
        <Row
          term="Soundings"
          value={`${soundings.value} quotes landed${soundings.complete ? "" : ` — ${soundings.note.replace(/\.$/, "")}`}`}
        />
      </dl>
      <p className="mt-3 text-xs">
        Point-in-time quotes. Capacity is bounded by the sizes tested. Not an oracle, a risk score, or a recommendation.
      </p>
    </div>
  );
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-semibold">{term}</dt>
      <dd className="min-w-0 break-all">{value}</dd>
    </div>
  );
}
