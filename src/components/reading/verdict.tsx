"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisReport, QuoteRow, Scenario } from "@/lib/types";
import { DEBT_ASSETS } from "@/lib/addr";
import { encodeReportFragment } from "@/lib/share";
import { ladderCsv } from "@/lib/export";
import { formatUsd } from "@/lib/calc/amount";
import { ladderToExposure } from "@/lib/calc/ladder-input";
import { VERDICT_META, verdictCopy } from "@/lib/verdict-copy";
import { Tag } from "@/components/ui/tag";
import { Button } from "@/components/ui/button";
import { CheckIcon, DownloadIcon, LinkIcon, PrintIcon, SoundIcon } from "@/components/ui/icons";
import { CoverageBar } from "./coverage-bar";
import { cn } from "@/lib/cn";

export function debtLabel(mint: string): string {
  const label = DEBT_ASSETS.find((d) => d.mint === mint)?.label ?? "the debt asset";
  return label === "SOL (wrapped)" ? "SOL" : label;
}

/** The size at which the primary lane first broke the limit, if it did. */
export function cliffUsd(report: AnalysisReport): number | null {
  const { capacity } = report;
  return capacity.cliffIndex !== null ? (capacity.rows[capacity.cliffIndex]?.sizeUsd ?? null) : null;
}

function smallestQuoted(rows: QuoteRow[]): { sizeUsd: number; costPct: number } | null {
  const quoted = rows
    .filter((r) => r.status === "quoted" && r.shortfallPct !== undefined)
    .sort((a, b) => a.sizeUsd - b.sizeUsd);
  return quoted.length ? { sizeUsd: quoted[0].sizeUsd, costPct: quoted[0].shortfallPct as number } : null;
}

/**
 * Whether the capacity note says something the verdict does not. A plain
 * cliff (every size passes up to one figure, then breaks at a larger one) is
 * already stated by the headline and the readouts; an untested maximum or
 * non-monotonic routing is not, so those notes are shown.
 */
function noteAddsToVerdict(report: AnalysisReport): boolean {
  const { capacity } = report;
  if (!capacity.boundNote) return false;
  const cliff = capacity.cliffIndex !== null ? capacity.rows[capacity.cliffIndex] : null;
  const plainCliff = cliff !== null && capacity.maxObservedPassingUsd !== null && cliff.sizeUsd > capacity.maxObservedPassingUsd;
  return !plainCliff;
}

/** The verdict sentence and its one line of why, for a finished report. */
export function reportCopy(report: AnalysisReport): { headline: string; detail: string } {
  const { scenario, capacity, verdict } = report;
  return verdictCopy({
    verdict,
    exposureUsd: scenario.exposureUsd,
    limitPct: scenario.impactConstraintPct,
    capacityUsd: capacity.maxObservedPassingUsd,
    cliffUsd: cliffUsd(report),
    debtSymbol: debtLabel(scenario.debtMint),
    smallest: smallestQuoted(capacity.rows),
  });
}

/**
 * The verdict: a tag for the category, one sentence for the answer, one line
 * for why, and the coverage bar. Words and bar come from the same numbers;
 * the tag is a judgement, the bar a measurement, and they are kept apart.
 */
export function VerdictHead({
  report,
  stale,
  onRun,
}: {
  report: AnalysisReport;
  stale: boolean;
  /** run a follow-up question (e.g. the same one, sounded up to the exposure) */
  onRun?: (next: AnalysisReport["scenario"]) => void;
}) {
  const { scenario, capacity, verdict } = report;
  const meta = VERDICT_META[verdict];
  const debt = debtLabel(scenario.debtMint);
  const copy = reportCopy(report);
  const measurable = verdict === "capacity_sufficient" || verdict === "capacity_partial" || verdict === "capacity_unknown";
  const taken = new Date(report.createdAt);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Tag tone={meta.tone}>{meta.label}</Tag>
        <p className={cn("text-sm", stale ? "text-caution" : "text-ink-3")}>
          {stale ? "Answers your previous question: " : "Answering "}
          <span className="tnum">
            {formatUsd(scenario.exposureUsd, 0)} into {debt} at {scenario.impactConstraintPct}%
          </span>
          , taken{" "}
          <time dateTime={taken.toISOString()} title={taken.toString()}>
            {taken.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </time>
        </p>
      </div>
      <h2 id="reading-h" tabIndex={-1} className="outline-none title-wide mt-4 max-w-3xl text-2xl font-semibold text-ink sm:text-3xl">
        {copy.headline}
      </h2>
      <p className="mt-2 max-w-2xl text-base text-ink-2">{copy.detail}</p>
      {measurable ? (
        <CoverageBar
          className="mt-6 max-w-3xl"
          exposureUsd={scenario.exposureUsd}
          capacityUsd={capacity.maxObservedPassingUsd}
          untested={verdict === "capacity_unknown"}
        />
      ) : null}
      {noteAddsToVerdict(report) ? (
        <p className="mt-3 max-w-2xl text-sm text-ink-3">{capacity.boundNote}.</p>
      ) : null}
      {verdict === "capacity_unknown" && onRun ? (
        <Button
          variant="primary"
          className="no-print mt-5"
          onClick={() => onRun({ ...scenario, ladderUsd: ladderToExposure(scenario.ladderUsd, scenario.exposureUsd) })}
        >
          <SoundIcon />
          Sound up to {formatUsd(scenario.exposureUsd, 0)}
        </Button>
      ) : null}
    </div>
  );
}

/** The figures a listing decision turns on, each with what it means. */
export function Readouts({ report }: { report: AnalysisReport }) {
  const { capacity, scenario, verdict } = report;
  const cap = capacity.maxObservedPassingUsd;
  const cliff = cliffUsd(report);
  const soundings = soundingsReadout(capacity.rows, scenario);
  const untested = verdict === "capacity_unknown";
  const rest = cap !== null ? Math.max(0, scenario.exposureUsd - cap) : scenario.exposureUsd;

  return (
    <dl className="print-keep grid grid-cols-2 border-t border-line lg:grid-cols-4">
      <Readout
        term="Capacity"
        value={cap !== null ? formatUsd(cap, 0) : "None"}
        note={cap !== null ? `Largest sale that cleared ${scenario.impactConstraintPct}%.` : "No tested size cleared the limit."}
        tone={cap === null ? "hazard" : undefined}
      />
      <Readout
        term="The cliff"
        value={cliff !== null ? formatUsd(cliff, 0) : "Not reached"}
        note={cliff !== null ? "First size past your limit." : "Every tested size stayed within it."}
        className="border-l"
      />
      <Readout
        term={untested ? "Untested" : "Uncovered"}
        value={rest > 0 ? formatUsd(rest, 0) : "None"}
        note={untested ? "Beyond the largest size sounded." : rest > 0 ? "Exposure the market didn’t absorb." : "The whole exposure is covered."}
        tone={rest > 0 && !untested ? "hazard" : undefined}
        className="max-lg:border-t lg:border-l"
      />
      <Readout
        term="Soundings"
        value={soundings.value}
        note={soundings.note}
        className="border-l max-lg:border-t"
      />
    </dl>
  );
}

/**
 * Quotes that landed, out of every rung the run set out to sound. A
 * configured rung with no row was never sounded: the run ended early (a
 * dropped connection, or the server stopping after repeated failures), and
 * the count must not read as complete.
 */
export function soundingsReadout(
  rows: QuoteRow[],
  scenario: Scenario,
): { value: string; note: string; complete: boolean } {
  const quoted = rows.filter((r) => r.status === "quoted").length;
  const failed = rows.length - quoted;
  const sounded = new Set(rows.map((r) => `${r.engine}:${r.sizeUsd}`));
  const unsounded = scenario.engines.reduce(
    (n, e) => n + scenario.ladderUsd.filter((s) => !sounded.has(`${e}:${s}`)).length,
    0,
  );
  return {
    value: `${quoted} of ${rows.length + unsounded}`,
    note:
      failed && unsounded
        ? `${failed} returned no quote; ${unsounded} never sounded.`
        : failed
          ? `${failed} returned no quote.`
          : unsounded
            ? `${unsounded} never sounded: the run ended early.`
            : "Every quote landed.",
    complete: failed === 0 && unsounded === 0,
  };
}

function Readout({
  term,
  value,
  note,
  tone,
  className,
}: {
  term: string;
  value: string;
  note: string;
  tone?: "hazard";
  className?: string;
}) {
  return (
    <div className={cn("border-line px-5 py-4 sm:px-7", className)}>
      <dt className="text-sm text-ink-3">{term}</dt>
      <dd>
        <span className={cn("mt-1 block text-xl font-semibold tnum sm:text-2xl", tone === "hazard" ? "text-hazard" : "text-ink")}>
          {value}
        </span>
        <span className="mt-1 block text-xs text-ink-3">{note}</span>
      </dd>
    </div>
  );
}

/**
 * Keep, share, print. A copied link carries the whole reading in the URL
 * fragment (never sent to a server), so it outlives the server-side store.
 */
export function ReadingActions({ report, reportId }: { report: AnalysisReport; reportId: string | null }) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const say = (ok: boolean, text: string) => {
    setStatus({ ok, text });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(null), 3200);
  };

  // The link is compressed ahead of the click: Safari only lets a page
  // write the clipboard within the click itself, and an await on the
  // compression first spent that permission ("Couldn’t copy").
  const [encoded, setEncoded] = useState<{ report: AnalysisReport; fragment: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    encodeReportFragment(report).then((fragment) => {
      if (alive) setEncoded({ report, fragment });
    });
    return () => {
      alive = false;
    };
  }, [report]);

  const copyLink = async () => {
    try {
      const base = `${window.location.origin}/analyze/${report.scenario.collateralMint}`;
      const fragment = encoded?.report === report ? encoded.fragment : await encodeReportFragment(report);
      if (fragment) {
        await navigator.clipboard.writeText(`${base}#${fragment}`);
        say(true, "Link copied. The whole reading travels in it, so it never expires.");
      } else if (reportId) {
        await navigator.clipboard.writeText(`${base}?report=${reportId}`);
        say(true, "Link copied. It expires with the server’s copy of the reading.");
      } else {
        say(false, "No link is available. Download the reading instead.");
      }
    } catch {
      say(false, "Couldn’t copy. Download the reading instead.");
    }
  };

  // Provider-supplied symbol → filename: keep it to a safe, short slug.
  const slug =
    (report.identity.token?.symbol ?? report.scenario.collateralMint.slice(0, 6))
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "asset";
  const stamp = `${slug}-${new Date(report.createdAt).toISOString().slice(0, 10)}`;

  const save = (blob: Blob, filename: string) => {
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

  return (
    <div className="no-print w-full xs:w-auto">
      {/* two by two on a phone, so no action is left alone on a second row */}
      <div className="grid grid-cols-2 gap-2 xs:flex xs:flex-wrap xs:items-center">
        <Button size="sm" onClick={copyLink}>
          {status?.ok ? <CheckIcon className="text-cover" /> : <LinkIcon />}
          Copy link
        </Button>
        <Button size="sm" onClick={() => window.print()}>
          <PrintIcon />
          Print
        </Button>
        <Button
          size="sm"
          onClick={() => save(new Blob([ladderCsv(report)], { type: "text/csv;charset=utf-8" }), `depthline-soundings-${stamp}.csv`)}
          title="The soundings as a spreadsheet"
        >
          <DownloadIcon />
          CSV
        </Button>
        <Button
          size="sm"
          onClick={() =>
            save(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), `depthline-reading-${stamp}.json`)
          }
          title="The full reading, every value with its source"
        >
          <DownloadIcon />
          JSON
        </Button>
      </div>
      <p role="status" className={cn("mt-2 min-h-5 text-sm", status?.ok ? "text-cover" : "text-hazard")}>
        {status?.text ?? ""}
      </p>
    </div>
  );
}
