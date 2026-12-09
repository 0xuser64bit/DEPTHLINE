"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AnalysisReport, Concentration, Provenance, QuoteRow, Scenario } from "@/lib/types";
import { SectionHeader, Spinner, ErrorNote } from "@/components/ui/display";
import { ProvenanceBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/controls";
import { RememberPreflight } from "@/components/recents";
import { ScenarioForm } from "./scenario-form";
import { IdentitySection, HolderSection } from "./identity-section";
import { LadderDisplay, soundingPlan } from "./ladder-display";
import { ReportView, PrintHeader } from "./report-view";
import { usePreflight, type IdentityPayload } from "./use-preflight";

export function Workbench({ mint: mintInput }: { mint: string }) {
  const p = usePreflight(mintInput);
  const {
    addressValid,
    phase,
    phaseError,
    retryIdentity,
    identity,
    marketError,
    marketLoading,
    retryMarket,
    holders,
    holdersNote,
    holdersLoading,
    reportNotice,
    scenario,
    setScenario,
    scenarioStale,
    runScenario,
    rows,
    runProgress,
    runStartedAt,
    runNotice,
    runError,
    streamCapacity,
    report,
    reportId,
    run,
    stop,
  } = p;
  const market = p.market ? { market: p.market } : null;
  const runLadder = () => run();
  const running = phase === "running";

  if (phase === "loading") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-32">
        <Spinner className="size-5" />
        <p className="text-[13px] text-ink-dim">Verifying mint onchain…</p>
        <p className="num text-[10.5px] text-ink-faint">public RPC · this can take a few seconds</p>
      </div>
    );
  }
  if (phase === "invalid" || phase === "error") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-28">
        <div className="w-full max-w-md">
          <ErrorNote title={phaseError?.title ?? "error"} detail={phaseError?.detail} />
        </div>
        <div className="flex items-center gap-5">
          {addressValid && phaseError?.retryable ? (
            <Button onClick={retryIdentity}>retry</Button>
          ) : null}
          <Link href="/" className="label text-signal hover:underline">
            ← back to search
          </Link>
        </div>
      </div>
    );
  }
  if (!identity || !scenario) return null;

  const displayScenario = runScenario ?? scenario;

  return (
    <main id="main" tabIndex={-1} className="flex flex-1 flex-col gap-7">
      <h1 className="sr-only">
        Collateral preflight — {identity.token?.symbol ?? identity.token?.name ?? mintInput}
      </h1>
      {report ? <PrintHeader report={report} /> : null}
      <RememberPreflight mint={mintInput} symbol={identity.token?.symbol ?? null} name={identity.token?.name ?? null} />
      {running ? <RunBanner rows={rows} scenario={scenario} startedAt={runStartedAt} onStop={stop} /> : null}
      {reportNotice ? (
        <div role="status" className="border border-signal-dim bg-signal/5 px-4 py-2.5 text-[11.5px] text-signal-bright">
          {reportNotice}
        </div>
      ) : null}

      <IdentitySection
        mint={identity.mint}
        token={identity.token}
        referencePrice={identity.referencePrice}
        market={market?.market ?? null}
        marketError={marketError}
        marketLoading={marketLoading}
        onRetryMarket={retryMarket}
        holders={
          phase !== "report" && (holders || holdersLoading || holdersNote) ? (
            <HolderSection concentration={holders} note={holdersNote} loading={holdersLoading} />
          ) : null
        }
      />

      <section>
        <SectionHeader
          index="02"
          title="Liquidation scenario"
          subtitle="Set the exposure to cover, the asset to sell into, and the execution cost you’ll accept at liquidation."
        />
        <div className="mt-4">
          <ScenarioForm
            scenario={scenario}
            onChange={setScenario}
            disabled={running}
            totalReserveUsd={market?.market.totalReserveUsd ?? null}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button size="lg" onClick={runLadder} disabled={running} className="min-w-[210px]">
            {running ? <Spinner className="border-canvas/30 border-t-canvas" /> : null}
            {running ? "Quoting ladder…" : rows.length > 0 && phase === "ready" ? "Re-quote ladder" : "Quote liquidation ladder"}
          </Button>
          {running && runProgress ? (
            <span className="num text-[12px] text-ink-dim" role="status">
              {runProgress}
            </span>
          ) : null}
        </div>
        {runNotice && !running ? (
          <p role="status" className="num mt-2 text-[11.5px] text-signal">
            {runNotice}
          </p>
        ) : null}
        {runError && !running ? (
          <div className="mt-3">
            <ErrorNote title={runError.title} detail={runError.detail} />
          </div>
        ) : null}
      </section>

      {scenarioStale ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 border border-signal-dim bg-signal/5 px-4 py-2.5">
          <span className="text-[11.5px] text-ink-dim">
            Scenario changed — readings below still use the previous settings.
          </span>
          <Button size="sm" onClick={runLadder} disabled={running}>
            Re-quote with new settings
          </Button>
        </div>
      ) : null}

      <div id="reading" className="scroll-mt-20">
      <LadderDisplay
        rows={rows}
        scenario={displayScenario}
        running={running}
        report={report}
        streamCapacity={streamCapacity}
        runStartedAt={runStartedAt}
      />
      </div>

      {phase === "report" && report ? <ReportView report={report} reportId={reportId} /> : null}

      <ProvenanceStrip identity={identity} market={market} holders={holders} report={report} />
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

/**
 * ProvenanceStrip — the source classes actually present in this view, each
 * with its real endpoint and retrieval time. The previous strip rendered
 * hard-coded example badges (helius / analyst / free-key at epoch 0), which
 * claimed sources this deployment may never have used.
 */
function ProvenanceStrip({
  identity,
  market,
  holders,
  report,
}: {
  identity: IdentityPayload | null;
  market: { market: import("@/lib/types").MarketQuality } | null;
  holders: Concentration | null;
  report: AnalysisReport | null;
}) {
  const items: Provenance[] = [];
  const seen = new Set<Provenance["kind"]>();
  const add = (p: Provenance | null | undefined) => {
    if (!p || seen.has(p.kind)) return;
    seen.add(p.kind);
    items.push(p);
  };
  add(identity?.mint.provenance);
  add(identity?.token?.provenance);
  if (identity?.referencePrice) {
    add({
      kind: "jupiter",
      endpoint: "/price/v3",
      plan: identity.referencePrice.plan ?? "keyless",
      retrievedAt: identity.referencePrice.retrievedAt,
    });
  }
  add(market?.market.pools[0]?.provenance);
  add(market?.market.volatility.provenance);
  add(holders?.provenance);
  for (const finding of report?.findings ?? []) for (const evidence of finding.evidence) add(evidence.provenance);

  if (items.length === 0) return null;
  return (
    <div className="mt-2 border-t border-rule pt-4">
      <div className="label mb-2 flex items-baseline justify-between gap-3">
        <span>provenance · sources in this view</span>
        <span className="text-[9px] tracking-normal text-ink-faint normal-case">hover a badge for endpoint and time</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {items.map((p) => (
          <ProvenanceBadge key={p.kind} provenance={p} />
        ))}
      </div>
    </div>
  );
}
