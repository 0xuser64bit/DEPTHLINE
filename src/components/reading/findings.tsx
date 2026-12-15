import type { Finding } from "@/lib/types";
import { SEVERITY_LABEL, SeverityGlyph, SourceMark } from "@/components/ui/tag";
import { cn } from "@/lib/cn";

const RANK = { flag: 0, caution: 1, info: 2 } as const;

/**
 * What the evidence says. Deterministic checks only — each finding names its
 * evidence and every piece of evidence names its source. What needs
 * attention leads; what was merely observed follows.
 */
export function Findings({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null;
  const sorted = [...findings].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const attention = sorted.filter((f) => f.severity !== "info");
  const observed = sorted.filter((f) => f.severity === "info");

  return (
    <section aria-labelledby="findings-h" className="print-break">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="findings-h" className="title-wide text-xl font-semibold text-ink">
          What the evidence says
        </h2>
        <p className="text-sm text-ink-3">
          Depthline’s own fixed rules over the evidence above — not CoinGecko fields. No score, no recommendation.
        </p>
      </div>

      {attention.length ? (
        <FindingGroup
          title="Needs attention"
          count={attention.length}
          findings={attention}
          className="mt-5"
        />
      ) : (
        <p className="mt-5 rounded-lg border border-line bg-sheet px-5 py-4 text-sm text-ink-2">
          Nothing needs attention. Every check below passed or is informational.
        </p>
      )}
      {observed.length ? (
        <div className="mt-8">
          <h3 className="text-sm font-medium text-ink-2">
            Observed <span className="text-ink-3 tnum">({observed.length})</span>
          </h3>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-sheet">
            {observed.map((f) => (
              <li key={f.id} className="print-keep px-5 py-4">
                <h4 className="text-sm font-semibold text-ink">{f.title}</h4>
                <p className="mt-1 text-sm text-ink-2 wrap-break-word">{f.body}</p>
                {f.evidence.length ? (
                  <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    {f.evidence.map((e, i) => (
                      <div key={i} className="flex min-w-0 items-baseline gap-1.5">
                        <dt className="shrink-0 text-ink-3">{e.label}</dt>
                        <dd className="flex min-w-0 items-baseline gap-1.5">
                          {e.value ? <span className="min-w-0 font-medium text-ink-2 tnum wrap-anywhere">{e.value}</span> : null}
                          <SourceMark provenance={e.provenance} compact={Boolean(e.value)} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function FindingGroup({
  title,
  count,
  findings,
  className,
}: {
  title: string;
  count: number;
  findings: Finding[];
  className?: string;
}) {
  return (
    <div className={className}>
      <h3 className="text-sm font-medium text-ink-2">
        {title} <span className="text-ink-3 tnum">({count})</span>
      </h3>
      <ul className="mt-3 space-y-3">
        {findings.map((f) => (
          <li key={f.id}>
            <FindingCard finding={f} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function FindingCard({ finding }: { finding: Finding }) {
  const { severity } = finding;
  return (
    <article
      aria-labelledby={`f-${finding.id}`}
      className={cn(
        "print-keep rounded-lg border bg-sheet",
        severity === "flag" ? "border-hazard/35" : severity === "caution" ? "border-caution/35" : "border-line",
      )}
    >
      {/* The severity word sits beside the title only; the body runs on under
          it, so a phone doesn't lose a column of every line to it. */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 px-5 pt-4">
        <SeverityGlyph severity={severity} className="mt-0.5" />
        <h4 id={`f-${finding.id}`} className="text-base font-semibold text-ink">
          <span className="sr-only">{SEVERITY_LABEL[severity]}: </span>
          {finding.title}
        </h4>
        {severity !== "info" ? (
          <span
            aria-hidden="true"
            className={cn("text-xs font-medium", severity === "flag" ? "text-hazard" : "text-caution")}
          >
            {SEVERITY_LABEL[severity]}
          </span>
        ) : null}
        {/* a body can carry a 44-character address, which has nowhere to break */}
        <p className="col-span-2 col-start-2 mt-1 text-sm text-ink-2 wrap-break-word">{finding.body}</p>
      </div>
      {finding.evidence.length ? (
        <dl
          className={cn(
            "mt-3.5 grid gap-x-6 border-t border-line px-5 py-3",
            // a lone item keeps the full width: an address fits on one line
            finding.evidence.length > 1 && "sm:grid-cols-2",
          )}
        >
          {finding.evidence.map((e, i) => (
            <div key={i} className="flex min-w-0 items-baseline justify-between gap-3 py-1 text-sm">
              <dt className="shrink-0 text-ink-3">{e.label}</dt>
              <dd className="flex min-w-0 items-baseline gap-2">
                {e.value ? <span className="min-w-0 text-right font-medium text-ink tnum wrap-anywhere">{e.value}</span> : null}
                <SourceMark provenance={e.provenance} compact={Boolean(e.value)} />
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="pb-4" />
      )}
    </article>
  );
}
