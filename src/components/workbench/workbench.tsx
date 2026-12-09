"use client";

import { useEffect, useMemo, useState } from "react";
import type { QuoteRow, Scenario } from "@/lib/types";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ArrowLeftIcon, RetryIcon } from "@/components/ui/icons";
import { CONTAINER } from "@/components/shell/site-header";
import { MintSearch } from "@/components/mint-search";
import { RememberPreflight } from "@/components/recents";
import { cn } from "@/lib/cn";
import { AssetSkeleton } from "./asset-skeleton";
import { AssetHeader } from "./asset-header";
import { Question } from "./question";
import { Dossier } from "./dossier";
import { LadderDisplay, soundingPlan } from "./ladder-display";
import { ReportView, PrintHeader } from "./report-view";
import { usePreflight, type Problem } from "./use-preflight";

export function Workbench({ mint: mintInput }: { mint: string }) {
  const p = usePreflight(mintInput);
  const { phase, identity, scenario, report, running, rows } = p;

  if (phase === "loading") return <AssetSkeleton />;
  if (phase === "invalid" || phase === "error") {
    return <Unreadable mint={mintInput} problem={p.phaseError} onRetry={p.addressValid ? p.retryIdentity : null} />;
  }
  if (!identity || !scenario) return <AssetSkeleton />;

  const symbol = identity.token?.symbol?.trim() || `${mintInput.slice(0, 4)}…${mintInput.slice(-4)}`;
  const displayScenario = p.runScenario ?? scenario;

  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <RememberPreflight mint={mintInput} symbol={identity.token?.symbol ?? null} name={identity.token?.name ?? null} />
      {report ? <PrintHeader report={report} /> : null}
      <AssetHeader mint={identity.mint} token={identity.token} referencePrice={identity.referencePrice} />

      <div className={cn(CONTAINER, "grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_20.5rem] lg:gap-10 lg:py-10")}>
        <div className="min-w-0 space-y-6">
          {p.reportNotice ? <Notice tone="caution" title={p.reportNotice} /> : null}

          <Question
            scenario={scenario}
            symbol={symbol}
            totalReserveUsd={p.market?.totalReserveUsd ?? null}
            running={running}
            hasReading={rows.length > 0}
            stale={p.scenarioStale}
            progress={p.runProgress}
            onChange={p.setScenario}
            onRun={p.run}
            onStop={p.stop}
          />

          {p.runError && !running ? (
            <Notice tone="hazard" title={p.runError.title}>
              {p.runError.detail}
            </Notice>
          ) : null}
          {p.runNotice && !running ? <Notice tone="caution" title={p.runNotice} /> : null}

          <div id="reading" className="scroll-mt-6">
            {running ? (
              <RunBanner rows={rows} scenario={scenario} startedAt={p.runStartedAt} onStop={p.stop} />
            ) : null}
            <LadderDisplay
              rows={rows}
              scenario={displayScenario}
              running={running}
              report={report}
              streamCapacity={p.streamCapacity}
              runStartedAt={p.runStartedAt}
            />
            {phase === "report" && report ? <ReportView report={report} reportId={p.reportId} /> : null}
          </div>
        </div>

        <Dossier
          mint={identity.mint}
          market={p.market}
          marketLoading={p.marketLoading}
          marketError={p.marketError}
          onRetryMarket={p.retryMarket}
          holders={p.holders}
          holdersNote={p.holdersNote}
          holdersLoading={p.holdersLoading}
          report={report}
        />
      </div>
    </main>
  );
}

/**
 * The mint couldn't be read: say which way it failed, keep the address in
 * view, and offer the two ways forward — retry (only when the failure was
 * upstream) or check a different mint right here.
 */
function Unreadable({
  mint,
  problem,
  onRetry,
}: {
  mint: string;
  problem: Problem | null;
  onRetry: (() => void) | null;
}) {
  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <div className={cn(CONTAINER, "max-w-3xl py-16 sm:py-24")}>
        <p className="hydro text-base text-ink-3">No soundings at this position</p>
        <h1 className="title-wide mt-2 text-3xl font-semibold text-ink sm:text-4xl">{problem?.title ?? "This mint couldn’t be read"}</h1>
        {problem?.detail ? <p className="mt-3 max-w-xl text-base text-ink-2">{problem.detail}</p> : null}
        <p className="addr mt-4 text-sm break-all text-ink-3">{mint}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          {onRetry && problem?.retryable ? (
            <Button variant="primary" onClick={onRetry}>
              <RetryIcon />
              Try again
            </Button>
          ) : null}
          <ButtonLink href="/">
            <ArrowLeftIcon />
            Back to home
          </ButtonLink>
        </div>
        <div className="mt-14 border-t border-line pt-8">
          <h2 className="text-base font-semibold text-ink">Check a different mint</h2>
          <div className="mt-4">
            <MintSearch />
          </div>
        </div>
      </div>
    </main>
  );
}

/**
 * RunBanner — the sounding, pinned. A run takes tens of seconds on the free
 * tier; the reader scrolls back through the dossier meanwhile. The run stays
 * visible at the top edge with its count, clock, and stop control — the
 * instrument never works invisibly.
 */
function RunBanner({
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
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (startedAt == null) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  const plan = useMemo(() => soundingPlan(scenario, rows), [scenario, rows]);
  const n = rows.length;
  return (
    <div className="sticky top-0 z-30 -mx-1 mb-1 flex items-center gap-3 border border-rule bg-panel/95 px-4 py-2 backdrop-blur-sm">
      {/* live region for the count, separate from the interactive row */}
      <span role="status" className="sr-only">
        {`Sounding in progress — ${n} of ${plan.length} rungs landed`}
      </span>
      <span aria-hidden="true" className="size-1.5 animate-pulse bg-signal motion-reduce:animate-none" />
      <span aria-hidden="true" className="label text-signal">
        quoting
      </span>
      <span aria-hidden="true" className="num text-[12px] text-ink-dim">
        {n} of {plan.length}
        {n > plan.length ? " · refining" : ""}
      </span>
      <span aria-hidden="true" className="num tabular-nums text-[11px] text-ink-faint">
        {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
      </span>
      <span aria-hidden="true" className="min-w-0 flex-1 truncate text-[11px] text-ink-mute">
        {n > plan.length ? "refining the cliff — extra rungs landing" : "live quotes land below as they arrive"}
      </span>
      <button
        type="button"
        onClick={onStop}
        className="label shrink-0 border border-rule-strong px-2 py-1 text-[10px] text-ink-mute transition-colors hover:border-fail/50 hover:text-fail"
      >
        stop run
      </button>
    </div>
  );
}
