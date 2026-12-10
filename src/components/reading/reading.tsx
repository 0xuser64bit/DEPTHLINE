"use client";

import type { AnalysisReport, CapacityResult, QuoteRow, Scenario } from "@/lib/types";
import { DepthProfile } from "@/components/depth/depth-profile";
import { formatUsd } from "@/lib/calc/amount";
import { RunBar } from "./run-bar";
import { plural } from "@/lib/plural";
import { ReadingActions, Readouts, VerdictHead, debtLabel, reportCopy } from "./verdict";
import { Findings } from "./findings";

/**
 * The reading: one plate that holds the answer — verdict, depth profile,
 * the figures — then the findings beneath it. (Every sounding is listed
 * full-width below the workbench; see SoundingsTable.) Before a
 * run the plate shows the water unsounded, with the planned leads hanging
 * from the top edge; during a run the soundings land on it one by one.
 */
export function Reading({
  rows,
  scenario,
  report,
  reportId,
  streamCapacity,
  running,
  runStartedAt,
  stale,
  symbol,
  onStop,
  onRun,
}: {
  rows: QuoteRow[];
  /** the scenario the soundings on the page were taken with */
  scenario: Scenario;
  report: AnalysisReport | null;
  reportId: string | null;
  streamCapacity: CapacityResult | null;
  running: boolean;
  runStartedAt: number | null;
  stale: boolean;
  symbol: string;
  onStop: () => void;
  onRun: (next: Scenario) => void;
}) {
  const capacity = report?.capacity ?? streamCapacity;
  const state = running ? "running" : rows.length ? "done" : "idle";

  return (
    <section
      id="reading"
      aria-labelledby="reading-h"
      data-reading={report ? "report" : state}
      className="scroll-mt-4 space-y-10"
    >
      <div>
        {/* Out of flow: a run starting or ending never moves the page. */}
        {running ? <RunBar rows={rows} scenario={scenario} startedAt={runStartedAt} onStop={onStop} /> : null}

        {/* On paper the plate may split between its parts (each kept whole),
            so it starts on the first page instead of leaving it half empty. */}
        <div className="overflow-hidden rounded-xl border border-line bg-sheet print:overflow-visible">
          <div className="print-keep px-5 pt-6 pb-5 sm:px-7">
            {report ? (
              <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                <div className="min-w-0 flex-[1_1_28rem]">
                  <VerdictHead report={report} stale={stale} onRun={onRun} />
                </div>
                <ReadingActions report={report} reportId={reportId} />
              </div>
            ) : (
              <PendingHead state={state} symbol={symbol} scenario={scenario} />
            )}
          </div>

          <div className="px-3 pb-4 sm:px-5">
            <DepthProfile
              rows={rows}
              scenario={scenario}
              capacityUsd={capacity?.maxObservedPassingUsd ?? null}
              state={state}
              title={`Depth profile for selling ${symbol} into ${debtLabel(scenario.debtMint)}`}
            />
          </div>

          {report ? <Readouts report={report} /> : null}
        </div>
      </div>

      {report ? <Findings findings={report.findings} /> : null}

      {/* Announces a reading as it lands. A reading opened from a link is
          already on the page at load, so it is not read out twice. */}
      <p aria-live="polite" className="sr-only">
        {report ? `Reading ready. ${reportCopy(report).headline}` : ""}
      </p>
    </section>
  );
}

function PendingHead({
  state,
  symbol,
  scenario,
}: {
  state: "idle" | "running" | "done";
  symbol: string;
  scenario: Scenario;
}) {
  const debt = debtLabel(scenario.debtMint);
  if (state === "running") {
    return (
      <>
        <h2 id="reading-h" tabIndex={-1} className="outline-none title-wide text-xl font-semibold text-ink sm:text-2xl">
          Sounding the market
        </h2>
        <p className="mt-1.5 max-w-2xl text-base text-ink-2">
          Each mark is a live quote for selling that much {symbol} into {debt}. The verdict is assembled when the last
          one lands.
        </p>
      </>
    );
  }
  if (state === "done") {
    return (
      <>
        <h2 id="reading-h" tabIndex={-1} className="outline-none title-wide text-xl font-semibold text-ink sm:text-2xl">
          Soundings so far
        </h2>
        <p className="mt-1.5 max-w-2xl text-base text-ink-2">
          The run didn’t finish, so there is no verdict. Run the preflight again for a complete reading.
        </p>
      </>
    );
  }
  return (
    <>
      <h2 id="reading-h" tabIndex={-1} className="outline-none title-wide text-xl font-semibold text-ink sm:text-2xl">
        No reading yet
      </h2>
      <p className="mt-1.5 max-w-2xl text-base text-ink-2">
        The preflight will quote a sale of {symbol} into {debt} at {plural(scenario.ladderUsd.length, "size")}
        {scenario.engines.length > 1 ? " on both lanes" : ""}, up to{" "}
        <span className="tnum">{formatUsd(Math.max(...scenario.ladderUsd, 0), 0)}</span>, and draw where the cost
        crosses your {scenario.impactConstraintPct}% limit.
      </p>
    </>
  );
}
