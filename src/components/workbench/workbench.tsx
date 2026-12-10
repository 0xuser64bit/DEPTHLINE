"use client";

import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { ArrowLeftIcon, ChevronRightIcon, RetryIcon } from "@/components/ui/icons";
import { CONTAINER } from "@/components/shell/site-header";
import { MintSearch } from "@/components/mint-search";
import { RememberPreflight } from "@/components/recents";
import { cn } from "@/lib/cn";
import { AssetSkeleton } from "./asset-skeleton";
import { AssetHeader } from "./asset-header";
import { Question } from "./question";
import { Dossier } from "./dossier";
import { Reading } from "@/components/reading/reading";
import { PrintHeader } from "@/components/reading/print-header";
import { SoundingsTable } from "@/components/reading/soundings-table";
import { usePreflight, type Problem } from "./use-preflight";

export function Workbench({ mint: mintInput }: { mint: string }) {
  const p = usePreflight(mintInput);
  const { phase, identity, scenario, report, running, rows } = p;

  if (phase === "loading") return <AssetSkeleton />;
  if (phase === "invalid" || phase === "error") {
    return <Unreadable mint={mintInput} problem={p.phaseError} onRetry={p.addressValid ? p.retryIdentity : null} />;
  }
  if (!identity || !scenario) return <AssetSkeleton />;

  const { token } = p;
  const symbol = token?.symbol?.trim() || `${mintInput.slice(0, 4)}…${mintInput.slice(-4)}`;
  const displayScenario = p.runScenario ?? scenario;

  return (
    <main id="main" tabIndex={-1} className="flex-1">
      <RememberPreflight mint={mintInput} symbol={token?.symbol ?? null} name={token?.name ?? null} />
      {report ? <PrintHeader report={report} /> : null}
      <AssetHeader mint={identity.mint} token={token} referencePrice={identity.referencePrice} />

      <div className={cn(CONTAINER, "grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_20.5rem] lg:gap-10 lg:py-10 print:py-4")}>
        <div className="min-w-0 space-y-6">
          {p.reportNotice ? <Notice tone="caution" title={p.reportNotice} /> : null}

          <Question
            scenario={scenario}
            symbol={symbol}
            totalReserveUsd={p.market?.totalReserveUsd ?? null}
            running={running}
            hasReading={rows.length > 0}
            stale={p.scenarioStale}
            onChange={p.setScenario}
            onRun={p.run}
          />

          {p.runError && !running ? (
            <Notice tone="hazard" title={p.runError.title}>
              {p.runError.detail}
            </Notice>
          ) : null}
          {p.runNotice && !running ? <Notice tone="caution" title={p.runNotice} /> : null}

          <Reading
            rows={rows}
            scenario={displayScenario}
            report={report}
            reportId={p.reportId}
            streamCapacity={p.streamCapacity}
            running={running}
            runStartedAt={p.runStartedAt}
            stale={p.scenarioStale}
            symbol={symbol}
            onStop={p.stop}
            onRun={p.run}
          />
        </div>

        <Dossier
          mint={identity.mint}
          market={p.market}
          marketLoading={p.marketLoading}
          marketError={p.marketError}
          marketRetryAt={p.marketRetryAt}
          onRetryMarket={p.retryMarket}
          holders={p.holders}
          holdersNote={p.holdersNote}
          holdersLoading={p.holdersLoading}
          report={report}
        />
      </div>

      {rows.length ? (
        <div className={cn(CONTAINER, "pb-16")}>
          <SoundingsTable rows={rows} scenario={displayScenario} />
        </div>
      ) : null}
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
          {problem?.next ? (
            <ButtonLink variant="primary" href={problem.next.href}>
              {problem.next.label}
              <ChevronRightIcon size={16} />
            </ButtonLink>
          ) : null}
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
          <div className="mt-4 max-w-2xl">
            <MintSearch />
          </div>
        </div>
      </div>
    </main>
  );
}
