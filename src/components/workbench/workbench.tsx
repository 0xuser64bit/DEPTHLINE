"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { USDC_MINT, isValidSolanaAddress } from "@/lib/addr";
import type {
  AnalysisReport,
  CapacityResult,
  Concentration,
  Engine,
  MarketQuality,
  MintVerification,
  Provenance,
  QuoteRow,
  ReferencePrice,
  Scenario,
  TokenIdentity,
} from "@/lib/types";
import { defaultLadder } from "@/lib/calc/capacity";
import { ladderEvents } from "@/lib/ladder-stream";
import { decodeReportFragment, parseScenarioParams, scenarioToSearchParams } from "@/lib/share";
import { SectionHeader, Spinner, ErrorNote } from "@/components/ui/display";
import { ProvenanceBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/controls";
import { RememberPreflight } from "@/components/recents";
import { ScenarioForm } from "./scenario-form";
import { IdentitySection, HolderSection } from "./identity-section";
import { LadderDisplay } from "./ladder-display";
import { ReportView, PrintHeader } from "./report-view";

type Phase = "loading" | "invalid" | "ready" | "running" | "report" | "error";

interface IdentityPayload {
  mint: MintVerification;
  token: TokenIdentity | null;
  referencePrice: ReferencePrice | null;
}

interface MarketPayload {
  market: MarketQuality;
  concentration: Concentration | null;
  concentrationNote: string | null;
}

export interface RawQuote {
  sizeUsd: number;
  engine: Engine;
  status: QuoteRow["status"];
  inputRaw: string;
  outRaw?: string;
  otherRaw?: string;
  priceImpactPct?: number | null;
  legs?: { label: string; percent: number; ammKey?: string }[];
  router?: string | null;
  quoteAt: number;
  error?: string;
}

/** Fetch with an overall timeout plus any caller signal; whichever fires first wins. */
async function fetchWithTimeout(url: string, ms: number, caller?: AbortSignal, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const onAbort = () => ctrl.abort();
  if (caller) {
    if (caller.aborted) ctrl.abort();
    else caller.addEventListener("abort", onAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener("abort", onAbort);
  }
}

function sameScenario(a: Scenario, b: Scenario): boolean {
  return (
    a.collateralMint === b.collateralMint &&
    a.debtMint === b.debtMint &&
    a.exposureUsd === b.exposureUsd &&
    a.impactConstraintPct === b.impactConstraintPct &&
    a.slippageBps === b.slippageBps &&
    JSON.stringify([...a.engines].sort()) === JSON.stringify([...b.engines].sort()) &&
    JSON.stringify(a.ladderUsd) === JSON.stringify(b.ladderUsd)
  );
}

export function Workbench({ mint: mintInput }: { mint: string }) {
  // Validate the address up front so a malformed URL does not fire three
  // doomed provider requests before the error state renders.
  const addressValid = useMemo(() => isValidSolanaAddress(mintInput), [mintInput]);
  const [phase, setPhase] = useState<Phase>(addressValid ? "loading" : "invalid");
  const [phaseError, setPhaseError] = useState<{ title: string; detail?: string; retryable?: boolean } | null>(
    addressValid ? null : { title: "Invalid Solana address", detail: "Paste a base58 mint address (32–44 characters)." },
  );
  const [mintAttempt, setMintAttempt] = useState(0);
  const [identity, setIdentity] = useState<IdentityPayload | null>(null);
  const [market, setMarket] = useState<MarketPayload | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  // Holder data + its caveat update together: the CoinGecko read can arrive
  // from the market payload while the onchain fallback is still in flight.
  const [holderState, setHolderState] = useState<{ data: Concentration | null; note: string | null }>({
    data: null,
    note: null,
  });
  // Starts true: the holder request begins with the page (see the effect
  // below); the flag only clears when that request settles.
  const [holdersLoading, setHoldersLoading] = useState(addressValid);
  const holders = holderState.data;
  const holdersNote = holderState.note;
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const [scenarioOverride, setScenarioOverride] = useState<Scenario | null>(null);
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [runProgress, setRunProgress] = useState<string | null>(null);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const [runError, setRunError] = useState<{ title: string; detail?: string } | null>(null);
  const [streamCapacity, setStreamCapacity] = useState<CapacityResult | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [runScenario, setRunScenario] = useState<Scenario | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const marketAbortRef = useRef<AbortController | null>(null);

  /**
   * CoinGecko entity labels are the better basis (they name entities);
   * onchain token accounts are a floor. A slower fallback must never
   * overwrite a CoinGecko result that landed first.
   */
  const applyHolders = useCallback((next: Concentration | null, note: string | null) => {
    setHolderState((prev) => {
      if (!next) return prev.data ? prev : { data: null, note: note ?? prev.note };
      if (prev.data?.basis === "coingecko-holders" && next.basis !== "coingecko-holders") return prev;
      return { data: next, note };
    });
  }, []);

  // ---- market structure ----------------------------------------------------
  const [marketAttempt, setMarketAttempt] = useState(0);
  useEffect(() => {
    if (!addressValid) return;
    let alive = true;
    const ctrl = new AbortController();
    marketAbortRef.current = ctrl;
    (async () => {
      try {
        const res = await fetchWithTimeout(`/api/market/${mintInput}?ohlcv=1&holders=1`, 45_000, ctrl.signal);
        const body = await res.json();
        if (!alive || ctrl.signal.aborted) return;
        if (!body.ok) {
          setMarketError(body.error?.message ?? "Market data unavailable.");
          return;
        }
        const data = body.data as MarketPayload;
        setMarket(data);
        setMarketError(null);
        if (data.concentration) applyHolders(data.concentration, data.concentrationNote);
        else if (data.concentrationNote) applyHolders(null, data.concentrationNote);
      } catch (err) {
        if (alive && !ctrl.signal.aborted) {
          setMarketError(
            err instanceof Error && err.name === "AbortError"
              ? "Market data request timed out."
              : "Market data request failed.",
          );
        }
      } finally {
        if (alive && !ctrl.signal.aborted) setMarketLoading(false);
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [mintInput, marketAttempt, applyHolders, addressValid]);

  // Holder fallback starts only once identity is resolved and no shared
  // report is loaded. Starting it at mount measurably delayed the dossier:
  // three RPC reads (mint + largest accounts + supply) share the public-RPC
  // gate, so the supplementary holder work pushed mint verification from
  // ~4.4s to ~7.8s. The dossier wins; holders load right after.
  useEffect(() => {
    if (!addressValid || !identity || report) return;
    let alive = true;
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetchWithTimeout(`/api/holders/${mintInput}`, 30_000, ctrl.signal);
        const body = await res.json();
        if (!alive || ctrl.signal.aborted) return;
        if (body.ok) {
          applyHolders(body.data.concentration as Concentration | null, body.data.note as string | null);
        } else {
          applyHolders(null, "Holder data unavailable.");
        }
      } catch (err) {
        if (alive && !ctrl.signal.aborted) {
          applyHolders(null, err instanceof Error && err.name === "AbortError" ? "Holder lookup timed out." : "Holder lookup failed.");
        }
      } finally {
        if (alive && !ctrl.signal.aborted) setHoldersLoading(false);
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [mintInput, addressValid, identity, report, applyHolders]);

  // ---- init: shared report (?report=id) or live identity -------------------
  useEffect(() => {
    if (!addressValid) return;
    let alive = true;

    (async () => {
      // Self-contained share links carry the whole report in the URL fragment
      // (never sent to the server), so they outlive the in-memory store.
      const hash = window.location.hash.replace(/^#/, "");
      if (hash.startsWith("r1.")) {
        const stored = await decodeReportFragment(hash);
        if (!alive) return;
        if (stored) {
          setIdentity({
            mint: stored.identity.mint,
            token: stored.identity.token,
            referencePrice: stored.referencePrices.find((p) => p.mint === stored.scenario.collateralMint) ?? null,
          });
          setScenarioOverride(stored.scenario);
          setRunScenario(stored.scenario);
          setRows(stored.capacity.rows);
          setReport(stored);
          setReportId(null);
          setPhase("report");
          setTimeout(() => {
            const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            document.getElementById("report")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
          }, 60);
          return;
        }
        setReportNotice("That shared link couldn’t be read — showing the live asset. Re-run to create a fresh report.");
      }

      const sharedId = new URLSearchParams(window.location.search).get("report");
      if (sharedId && /^[a-z0-9]{10,14}$/.test(sharedId)) {
        try {
          const res = await fetchWithTimeout(`/api/report?id=${sharedId}`, 20_000);
          const body = await res.json();
          if (!alive) return;
          if (body.ok) {
            const stored = body.data.report as AnalysisReport;
            setIdentity({
              mint: stored.identity.mint,
              token: stored.identity.token,
              referencePrice: stored.referencePrices.find((p) => p.mint === stored.scenario.collateralMint) ?? null,
            });
            setScenarioOverride(stored.scenario);
            setRunScenario(stored.scenario);
            setRows(stored.capacity.rows);
            setReport(stored);
            setReportId(sharedId);
            setPhase("report");
            setTimeout(() => {
              const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              document.getElementById("report")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
            }, 60);
            return;
          }
          setReportNotice("That shared report has expired — showing the live asset. Re-run for a fresh link.");
        } catch {
          if (alive) setReportNotice("Couldn’t load the shared report — showing the live asset.");
        }
      }

      try {
        const res = await fetchWithTimeout(`/api/mint/${mintInput}`, 30_000);
        const body = await res.json();
        if (!alive) return;
        if (!body.ok) {
          marketAbortRef.current?.abort();
          setPhase("invalid");
          setPhaseError({
            title:
              body.error?.code === "not_found"
                ? "No mint at this address"
                : body.error?.code === "invalid_address"
                  ? "Invalid Solana address"
                  : "Couldn’t verify this mint",
            detail: body.error?.message,
            // A wrong/absent mint won't appear on retry; upstream failures might.
            retryable: body.error?.code !== "not_found" && body.error?.code !== "invalid_address",
          });
          return;
        }
        setIdentity(body.data as IdentityPayload);
        setPhase("ready");
      } catch (err) {
        if (!alive) return;
        setPhase("error");
        setPhaseError({
          title: "Couldn’t reach the analysis service",
          detail:
            err instanceof Error && err.name === "AbortError"
              ? "Verification timed out — try again."
              : err instanceof TypeError
                ? "Network unavailable — check your connection and retry."
                : String(err),
          retryable: true,
        });
      }
    })();

    return () => {
      alive = false;
      abortRef.current?.abort();
    };
  }, [mintInput, addressValid, mintAttempt]);

  const retryIdentity = useCallback(() => {
    setPhase("loading");
    setPhaseError(null);
    setMarketLoading(true);
    setMarketError(null);
    setMarketAttempt((n) => n + 1);
    setMintAttempt((n) => n + 1);
    setHoldersLoading(true);
  }, []);

  const defaultScenario = useMemo<Scenario | null>(() => {
    if (!identity) return null;
    const base: Scenario = {
      collateralMint: mintInput,
      debtMint: USDC_MINT,
      exposureUsd: 50_000,
      impactConstraintPct: 5,
      ladderUsd: defaultLadder(market?.market.totalReserveUsd ?? null),
      slippageBps: 50,
      engines: ["onchain-dex"],
    };
    // A scenario carried in the URL (shared or refreshed) takes precedence.
    const fromUrl =
      typeof window !== "undefined" ? parseScenarioParams(new URLSearchParams(window.location.search), base) : null;
    return fromUrl ?? base;
  }, [identity, market, mintInput]);
  const scenario = scenarioOverride ?? defaultScenario;
  const setScenario = setScenarioOverride;
  const scenarioStale = Boolean(scenario && runScenario && !sameScenario(scenario, runScenario));

  // Mirror the scenario into the URL (replaceState — no history spam) so a
  // configured scenario is shareable and survives a refresh. Skipped while a
  // report is loaded, whose own link already encodes the state.
  useEffect(() => {
    if (!scenario || phase === "report") return;
    const params = scenarioToSearchParams(scenario);
    const url = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", url);
  }, [scenario, phase]);

  // ---- ladder run (NDJSON stream) -------------------------------------------
  const runLadder = useCallback(async () => {
    if (!scenario || !identity) return;
    const runSc = scenario;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("running");
    setRows([]);
    setReport(null);
    setReportId(null);
    setRunScenario(runSc);
    setRunNotice(null);
    setRunError(null);
    setStreamCapacity(null);
    setRunStartedAt(Date.now());
    setRunProgress("Starting…");
    const initialTargets = runSc.ladderUsd.length * runSc.engines.length;

    try {
      const res = await fetch("/api/ladder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(runSc),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => null);
        setPhase("ready");
        setRunError({ title: "Ladder run rejected", detail: errBody?.error?.message ?? `HTTP ${res.status}` });
        return;
      }

      const collected: QuoteRow[] = [];
      let streamPrices: ReferencePrice[] = [];
      let debtDecimals: number | undefined = undefined;
      let streamError: { code: string; message: string } | null = null;
      // The server always emits capacity after the first pass (success, or an
      // intentional abort after repeated failures). Its absence means the
      // stream was cut (e.g. the function hit maxDuration) and the rows are
      // not a finished ladder.
      let sawCapacity = false;

      for await (const event of ladderEvents(res.body)) {
        if (event.type === "row") {
          collected.push(event.row);
          setRows([...collected]);
          const n = collected.length;
          setRunProgress(
            n <= initialTargets ? `${n} of ${initialTargets} quotes in` : `${n} quotes in — refining the cliff`,
          );
        } else if (event.type === "price") {
          streamPrices = [event.collateral, event.debt];
          if (event.debt.decimals !== undefined) debtDecimals = event.debt.decimals;
        } else if (event.type === "mints") {
          debtDecimals = event.debt.decimals;
        } else if (event.type === "capacity") {
          sawCapacity = true;
          setStreamCapacity(event.capacity);
        } else if (event.type === "error") {
          streamError = { code: event.code, message: event.message };
        }
      }
      if (streamError && collected.length === 0) {
        setPhase("ready");
        setRunError({ title: "Quote engine unavailable", detail: streamError.message });
        return;
      }
      if (streamError) {
        setRunNotice(`Quote stream stopped after ${collected.length} quotes — the report below reflects partial data.`);
      } else if (!sawCapacity) {
        if (collected.length === 0) {
          setPhase("ready");
          setRunError({ title: "Quote stream ended unexpectedly", detail: "No quotes arrived. Retry the run." });
          return;
        }
        setRunNotice(
          `Quote stream ended before the ladder completed (${collected.length} quotes) — the report below reflects partial data.`,
        );
      }

      setRunProgress("Assembling assessment…");
      const rawQuotes: RawQuote[] = collected.map((r) => ({
        sizeUsd: r.sizeUsd,
        engine: r.engine,
        status: r.status,
        inputRaw: r.inputRaw ?? "0",
        outRaw: r.outRaw,
        otherRaw: r.worstCaseOutputRaw,
        priceImpactPct: r.apiPriceImpactPct,
        legs: r.legs,
        router: r.router,
        quoteAt: r.quoteAt,
        error: r.error,
      }));
      const reportRes = await fetch("/api/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scenario: runSc,
          mint: identity.mint,
          debtVerification: debtDecimals !== undefined ? { decimals: debtDecimals } : undefined,
          token: identity.token,
          market: market?.market ?? null,
          concentration: holders ?? market?.concentration ?? null,
          prices: streamPrices,
          rawQuotes,
        }),
        signal: ctrl.signal,
      });
      const reportBody = await reportRes.json();
      if (!reportBody.ok) {
        setPhase("ready");
        setRunError({ title: "Couldn’t assemble the report", detail: reportBody.error?.message });
        return;
      }
      setReport(reportBody.data.report as AnalysisReport);
      setReportId(reportBody.data.id as string);
      setPhase("report");
      // The reading is assembled — present it. The ladder stays one scroll-up
      // away; the decision is what the reader waited for.
      setTimeout(
        () =>
          document.getElementById("report")?.scrollIntoView({
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
            block: "start",
          }),
        80,
      );
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setPhase("ready");
        setRunNotice("Run stopped — rows shown are partial. No report was assembled.");
        return;
      }
      setPhase("ready");
      setRunError({
        title: "Run failed",
        detail: err instanceof TypeError ? "Network unavailable — check your connection and retry." : String(err),
      });
    }
  }, [scenario, identity, market, holders]);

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
      {running ? <RunBanner rows={rows} scenario={scenario} startedAt={runStartedAt} onStop={() => abortRef.current?.abort()} /> : null}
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
        onRetryMarket={() => {
          setMarketLoading(true);
          setMarketError(null);
          setMarketAttempt((n) => n + 1);
        }}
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
          {running ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="label text-ink-mute transition-colors hover:text-fail"
            >
              stop
            </button>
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

      <LadderDisplay
        rows={rows}
        scenario={displayScenario}
        running={running}
        report={report}
        streamCapacity={streamCapacity}
        runStartedAt={runStartedAt}
      />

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
  const target = scenario.ladderUsd.length * scenario.engines.length;
  const n = rows.length;
  return (
    <div className="sticky top-0 z-30 -mx-1 mb-1 flex items-center gap-3 border border-rule bg-panel/95 px-4 py-2 backdrop-blur-sm">
      {/* live region for the count, separate from the interactive row */}
      <span role="status" className="sr-only">
        {`Sounding in progress — ${n} of ${target} quotes landed`}
      </span>
      <span aria-hidden="true" className="size-1.5 animate-pulse bg-signal motion-reduce:animate-none" />
      <span aria-hidden="true" className="label text-signal">
        quoting
      </span>
      <span aria-hidden="true" className="num text-[12px] text-ink-dim">
        {Math.min(n, target)} of {target}
      </span>
      <span aria-hidden="true" className="num tabular-nums text-[11px] text-ink-faint">
        {String(Math.floor(elapsed / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
      </span>
      <span aria-hidden="true" className="min-w-0 flex-1 truncate text-[11px] text-ink-mute">
        {n > target ? "refining the cliff — extra rungs landing" : "live quotes land below as they arrive"}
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
  market: MarketPayload | null;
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
