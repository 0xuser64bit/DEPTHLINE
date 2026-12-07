"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { USDC_MINT, isValidSolanaAddress } from "@/lib/addr";
import type {
  AnalysisReport,
  Concentration,
  Engine,
  MarketQuality,
  MintVerification,
  QuoteRow,
  ReferencePrice,
  Scenario,
  TokenIdentity,
} from "@/lib/types";
import { defaultLadder } from "@/lib/calc/capacity";
import { decodeReportFragment, parseScenarioParams, scenarioToSearchParams } from "@/lib/share";
import { SectionHeader, Spinner, ErrorNote } from "@/components/ui/display";
import { ProvenanceBadge, Badge } from "@/components/ui/badges";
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
  const [phaseError, setPhaseError] = useState<{ title: string; detail?: string } | null>(
    addressValid ? null : { title: "Not a valid Solana address", detail: "Paste a base58 mint address (32–44 characters)." },
  );
  const [identity, setIdentity] = useState<IdentityPayload | null>(null);
  const [market, setMarket] = useState<MarketPayload | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [holders, setHolders] = useState<Concentration | null>(null);
  const [holdersLoading, setHoldersLoading] = useState(false);
  const [holdersNote, setHoldersNote] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const [scenarioOverride, setScenarioOverride] = useState<Scenario | null>(null);
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [runProgress, setRunProgress] = useState<string | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [runScenario, setRunScenario] = useState<Scenario | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const marketAbortRef = useRef<AbortController | null>(null);
  const holdersAbortRef = useRef<AbortController | null>(null);

  // ---- supplementary holders (CG in market payload, else /api/holders) -----
  const loadHolders = useCallback(async () => {
    holdersAbortRef.current?.abort();
    const ctrl = new AbortController();
    holdersAbortRef.current = ctrl;
    setHoldersLoading(true);
    try {
      const res = await fetchWithTimeout(`/api/holders/${mintInput}`, 30_000, ctrl.signal);
      const body = await res.json();
      if (ctrl.signal.aborted) return;
      if (body.ok) {
        setHolders(body.data.concentration as Concentration | null);
        setHoldersNote(body.data.note as string | null);
      } else {
        setHoldersNote("holder lookup failed");
      }
    } catch {
      if (!ctrl.signal.aborted) setHoldersNote("holder lookup timed out or failed");
    } finally {
      if (!ctrl.signal.aborted) setHoldersLoading(false);
    }
  }, [mintInput]);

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
          setMarketError(body.error?.message ?? "market data unavailable");
          return;
        }
        const data = body.data as MarketPayload;
        setMarket(data);
        setMarketError(null);
        if (data.concentration) {
          setHolders(data.concentration);
          setHoldersNote(data.concentrationNote);
        } else {
          void loadHolders();
        }
      } catch {
        if (alive && !ctrl.signal.aborted) setMarketError("market data request failed or timed out");
      } finally {
        if (alive && !ctrl.signal.aborted) setMarketLoading(false);
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [mintInput, marketAttempt, loadHolders, addressValid]);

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
          setTimeout(() => document.getElementById("report")?.scrollIntoView({ behavior: "smooth" }), 60);
          return;
        }
        setReportNotice("this shared link could not be read — showing the live asset instead");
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
            setTimeout(() => document.getElementById("report")?.scrollIntoView({ behavior: "smooth" }), 60);
            return;
          }
          setReportNotice("this shared report link has expired — showing the live asset instead; re-run to mint a fresh link");
        } catch {
          if (alive) setReportNotice("could not load the shared report — showing the live asset instead");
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
                ? "No mint exists at this address"
                : body.error?.code === "invalid_address"
                  ? "Not a valid Solana address"
                  : "Verification failed",
            detail: body.error?.message,
          });
          return;
        }
        setIdentity(body.data as IdentityPayload);
        setPhase("ready");
      } catch (err) {
        if (!alive) return;
        setPhase("error");
        setPhaseError({
          title: "Could not reach the analysis service",
          detail: err instanceof Error && err.name === "AbortError" ? "verification timed out — try again" : String(err),
        });
      }
    })();

    return () => {
      alive = false;
      abortRef.current?.abort();
      holdersAbortRef.current?.abort();
    };
  }, [mintInput, addressValid]);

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
    setRunProgress("starting…");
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
        setPhase("error");
        setPhaseError({ title: "Ladder run rejected", detail: errBody?.error?.message ?? `HTTP ${res.status}` });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const collected: QuoteRow[] = [];
      let streamPrices: ReferencePrice[] = [];
      let debtDecimals: number | undefined = undefined;
      let streamError: { code: string; message: string } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as
            | { type: "row"; row: QuoteRow }
            | { type: "capacity" }
            | { type: "error"; code: string; message: string }
            | { type: "price"; collateral: ReferencePrice; debt: ReferencePrice }
            | { type: "meta" }
            | { type: "mints"; debt: { decimals: number } };
          if (event.type === "row") {
            collected.push(event.row);
            setRows([...collected]);
            const n = collected.length;
            setRunProgress(
              n <= initialTargets ? `${n} of ${initialTargets} quotes landed` : `${n} quotes landed (incl. cliff refinement)`,
            );
          } else if (event.type === "price") {
            streamPrices = [event.collateral, event.debt];
            if (event.debt.decimals !== undefined) debtDecimals = event.debt.decimals;
          } else if (event.type === "mints") {
            debtDecimals = event.debt.decimals;
          } else if (event.type === "error") {
            streamError = { code: event.code, message: event.message };
          }
        }
      }
      if (streamError && collected.length === 0) {
        setPhase("error");
        setPhaseError({ title: "Quote engine unavailable", detail: streamError.message });
        return;
      }
      if (streamError) {
        setRunNotice(`the quote stream ended with an error after ${collected.length} quotes — the report below reflects partial data`);
      }

      setRunProgress("assembling report…");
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
        setPhase("error");
        setPhaseError({ title: "Report assembly failed", detail: reportBody.error?.message });
        return;
      }
      setReport(reportBody.data.report as AnalysisReport);
      setReportId(reportBody.data.id as string);
      setPhase("report");
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setPhase("ready");
        setRunNotice("run aborted — the rows below are a partial ladder; no report was assembled for them");
        return;
      }
      setPhase("error");
      setPhaseError({ title: "Run failed", detail: String(err) });
    }
  }, [scenario, identity, market, holders]);

  const running = phase === "running";

  if (phase === "loading") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-32">
        <Spinner className="size-5" />
        <p className="text-[13px] text-ink-dim">verifying mint onchain…</p>
      </div>
    );
  }
  if (phase === "invalid" || phase === "error") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-28">
        <div className="w-full max-w-md">
          <ErrorNote title={phaseError?.title ?? "error"} detail={phaseError?.detail} />
        </div>
        <Link href="/" className="label text-signal hover:underline">
          ← back to search
        </Link>
      </div>
    );
  }
  if (!identity || !scenario) return null;

  const displayScenario = runScenario ?? scenario;

  return (
    <main id="main" className="flex flex-1 flex-col gap-7">
      <h1 className="sr-only">
        Collateral preflight — {identity.token?.symbol ?? identity.token?.name ?? mintInput}
      </h1>
      {report ? <PrintHeader report={report} /> : null}
      <RememberPreflight mint={mintInput} symbol={identity.token?.symbol ?? null} name={identity.token?.name ?? null} />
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
      />

      {phase !== "report" && (holders || holdersLoading || holdersNote) ? (
        <HolderSection concentration={holders} note={holdersNote} loading={holdersLoading} />
      ) : null}

      <section>
        <SectionHeader
          index="02"
          title="Liquidation scenario"
          subtitle="Configure the exposure this asset would back, the asset it must unwind into, and the execution cost you would tolerate at liquidation."
        />
        <div className="mt-4">
          <ScenarioForm
            scenario={scenario}
            onChange={setScenario}
            disabled={running}
            totalReserveUsd={market?.market.totalReserveUsd ?? null}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={runLadder} disabled={running}>
            {running ? <Spinner className="border-canvas/30 border-t-canvas" /> : null}
            {running ? "Quoting ladder…" : rows.length > 0 && phase === "ready" ? "Re-run ladder" : "Quote liquidation ladder"}
          </Button>
          {running && runProgress ? (
            <span className="num text-[12px] text-ink-dim" role="status">
              {runProgress}
            </span>
          ) : null}
          {running ? (
            <button type="button" onClick={() => abortRef.current?.abort()} className="label text-ink-mute hover:text-fail">
              abort
            </button>
          ) : null}
        </div>
        {runNotice && !running ? (
          <p role="status" className="num mt-2 text-[11.5px] text-signal">
            {runNotice}
          </p>
        ) : null}
      </section>

      {scenarioStale ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 border border-signal-dim bg-signal/5 px-4 py-2.5">
          <span className="text-[11.5px] text-ink-dim">
            Scenario changed since this run — the readings below still reflect the previous settings.
          </span>
          <Button size="sm" onClick={runLadder} disabled={running}>
            Re-run with new settings
          </Button>
        </div>
      ) : null}

      <LadderDisplay rows={rows} scenario={displayScenario} running={running} report={report} />

      {phase === "report" && report ? <ReportView report={report} reportId={reportId} /> : null}

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-rule pt-4">
        <span className="label">provenance</span>
        <ProvenanceBadge provenance={{ kind: "onchain", source: "helius", retrievedAt: 0 }} />
        <ProvenanceBadge provenance={{ kind: "coingecko", endpoint: "x", plan: "analyst", retrievedAt: 0 }} />
        <ProvenanceBadge provenance={{ kind: "jupiter", endpoint: "x", plan: "free-key", retrievedAt: 0 }} />
        <ProvenanceBadge provenance={{ kind: "derived", spec: "—" }} />
        <ProvenanceBadge provenance={{ kind: "user" }} />
        <ProvenanceBadge provenance={{ kind: "unavailable", reason: "x" }} />
        <Badge>hover a badge for detail</Badge>
      </div>
    </main>
  );
}
