"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { USDC_MINT, isValidSolanaAddress } from "@/lib/addr";
import type {
  AnalysisReport,
  CapacityResult,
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
import { ladderEvents } from "@/lib/ladder-stream";
import { decodeReportFragment, parseScenarioParams, scenarioToSearchParams } from "@/lib/share";

/**
 * usePreflight — every request, stream and state transition behind the
 * analyze page, kept apart from how it is drawn.
 *
 *   loading → ready ⇄ running → report
 *         ↘ invalid / error (retryable when the failure was upstream)
 *
 * Identity, market structure and holders load in parallel and independently:
 * a slow or failed market read never blocks the run, and a shared report
 * (fragment or ?report=id) skips the live reads entirely.
 */

export type Phase = "loading" | "invalid" | "ready" | "running" | "report" | "error";

export interface IdentityPayload {
  mint: MintVerification;
  token: TokenIdentity | null;
  referencePrice: ReferencePrice | null;
}

export interface MarketPayload {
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

export interface Problem {
  title: string;
  detail?: string;
  retryable?: boolean;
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

export function sameScenario(a: Scenario, b: Scenario): boolean {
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

function scrollToReading() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("reading")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

export function usePreflight(mintInput: string) {
  // Validate the address up front so a malformed URL does not fire three
  // doomed provider requests before the error state renders.
  const addressValid = useMemo(() => isValidSolanaAddress(mintInput), [mintInput]);
  const [phase, setPhase] = useState<Phase>(addressValid ? "loading" : "invalid");
  const [phaseError, setPhaseError] = useState<Problem | null>(
    addressValid
      ? null
      : { title: "That isn’t a Solana mint address", detail: "Mint addresses are base58, 32–44 characters long." },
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
  const [runError, setRunError] = useState<Problem | null>(null);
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
              ? "The market data request timed out."
              : "The market data request failed.",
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

  const retryMarket = useCallback(() => {
    setMarketLoading(true);
    setMarketError(null);
    setMarketAttempt((n) => n + 1);
  }, []);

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

  // ---- init: shared report (fragment or ?report=id) or live identity --------
  useEffect(() => {
    if (!addressValid) return;
    let alive = true;

    const openStored = (stored: AnalysisReport, id: string | null) => {
      setIdentity({
        mint: stored.identity.mint,
        token: stored.identity.token,
        referencePrice: stored.referencePrices.find((p) => p.mint === stored.scenario.collateralMint) ?? null,
      });
      setScenarioOverride(stored.scenario);
      setRunScenario(stored.scenario);
      setRows(stored.capacity.rows);
      setReport(stored);
      setReportId(id);
      setPhase("report");
      setTimeout(scrollToReading, 60);
    };

    (async () => {
      // Self-contained share links carry the whole report in the URL fragment
      // (never sent to the server), so they outlive the in-memory store.
      const hash = window.location.hash.replace(/^#/, "");
      if (hash.startsWith("r1.")) {
        const stored = await decodeReportFragment(hash);
        if (!alive) return;
        if (stored) {
          openStored(stored, null);
          return;
        }
        setReportNotice("That shared link couldn’t be read, so this is the live asset. Run the preflight for a fresh report.");
      }

      const sharedId = new URLSearchParams(window.location.search).get("report");
      if (sharedId && /^[a-z0-9]{10,14}$/.test(sharedId)) {
        try {
          const res = await fetchWithTimeout(`/api/report?id=${sharedId}`, 20_000);
          const body = await res.json();
          if (!alive) return;
          if (body.ok) {
            openStored(body.data.report as AnalysisReport, sharedId);
            return;
          }
          setReportNotice("That shared report has expired, so this is the live asset. Run the preflight for a fresh link.");
        } catch {
          if (alive) setReportNotice("Couldn’t load the shared report, so this is the live asset.");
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
                  ? "That isn’t a Solana mint address"
                  : "Couldn’t verify this mint",
            detail:
              body.error?.code === "not_found"
                ? "Solana has no token mint at this address. Check it was copied in full, and that it is the token’s mint rather than a wallet or a token account."
                : body.error?.message,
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
              ? "Verification timed out. Try again."
              : err instanceof TypeError
                ? "The network is unavailable. Check your connection and try again."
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
  /**
   * Run the preflight. `next` lets a caller commit an edit and run in one
   * step (Enter in a field, a preset) without waiting for state to settle.
   */
  const run = useCallback(
    async (next?: Scenario) => {
      const runSc = next ?? scenario;
      if (!runSc || !identity) return;
      if (next) setScenarioOverride(next);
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
          setRunError({ title: "The quote run was rejected", detail: errBody?.error?.message ?? `HTTP ${res.status}` });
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
              n <= initialTargets ? `${n} of ${initialTargets} soundings in` : `${n} soundings in, refining the cliff`,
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
          setRunError({ title: "The quote engine is unavailable", detail: streamError.message });
          return;
        }
        if (streamError) {
          setRunNotice(`The quote stream stopped after ${collected.length} soundings. The reading reflects partial data.`);
        } else if (!sawCapacity) {
          if (collected.length === 0) {
            setPhase("ready");
            setRunError({ title: "The quote stream ended early", detail: "No quotes arrived. Run the preflight again." });
            return;
          }
          setRunNotice(
            `The quote stream ended before the ladder finished (${collected.length} soundings). The reading reflects partial data.`,
          );
        }

        setRunProgress("Assembling the reading…");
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
          setRunError({ title: "Couldn’t assemble the reading", detail: reportBody.error?.message });
          return;
        }
        setReport(reportBody.data.report as AnalysisReport);
        setReportId(reportBody.data.id as string);
        setPhase("report");
        // The reading is assembled — present it. The decision is what the
        // reader waited for.
        setTimeout(scrollToReading, 80);
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setPhase("ready");
          setRunNotice("Run stopped. The soundings shown are partial and no reading was assembled.");
          return;
        }
        setPhase("ready");
        setRunError({
          title: "The run failed",
          detail:
            err instanceof TypeError ? "The network is unavailable. Check your connection and try again." : String(err),
        });
      }
    },
    [scenario, identity, market, holders],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  return {
    mint: mintInput,
    addressValid,
    phase,
    phaseError,
    retryIdentity,
    identity,
    market: market?.market ?? null,
    marketError,
    marketLoading,
    retryMarket,
    holders,
    holdersNote,
    holdersLoading,
    reportNotice,
    scenario,
    setScenario: setScenarioOverride,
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
    running: phase === "running",
    run,
    stop,
  };
}

export type Preflight = ReturnType<typeof usePreflight>;
