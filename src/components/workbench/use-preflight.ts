"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultDebtFor, isValidSolanaAddress } from "@/lib/addr";
import type {
  AnalysisReport,
  CapacityResult,
  Concentration,
  MarketQuality,
  MintVerification,
  QuoteRow,
  ReferencePrice,
  Scenario,
  TokenIdentity,
} from "@/lib/types";
import { defaultLadder } from "@/lib/calc/capacity";
import { ladderEvents, ladderStartProblem, responseProblem } from "@/lib/ladder-stream";
import { rawQuotesFromRows } from "@/lib/raw-quotes";
import { plural } from "@/lib/plural";
import { decodeReportFragment, encodeReportFragment, parseScenarioParams, scenarioToSearchParams } from "@/lib/share";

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
  /** CoinGecko's token info flags (the honeypot check), read with the market */
  token: { honeypot: boolean | null; gtScore: number | null } | null;
  concentration: Concentration | null;
  concentrationNote: string | null;
}

/** Labels > accounts > shares: the richer of two holder readings wins. */
const BASIS_RANK: Record<Concentration["basis"], number> = {
  "coingecko-holders": 3,
  "token-accounts": 2,
  "coingecko-distribution": 1,
};

function richer(a: Concentration | null, b: Concentration | null): Concentration | null {
  if (!a) return b;
  if (!b) return a;
  return BASIS_RANK[b.basis] > BASIS_RANK[a.basis] ? b : a;
}

export interface Problem {
  title: string;
  detail?: string;
  retryable?: boolean;
  /** where the reader most likely meant to go (a token account's mint) */
  next?: { href: string; label: string };
}

/** Rate-limited market reads retried without a click before the button is left to the reader. */
const MAX_AUTO_RETRIES = 4;

const NOT_A_MINT_TITLE: Record<string, string> = {
  "token-account": "This is a token account, not a mint",
  wallet: "This is a wallet, not a mint",
  program: "This is a program, not a mint",
};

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

/** A fetch or stream read ended by its AbortController (Stop, a timeout, leaving the page). */
function isAbort(err: unknown): boolean {
  return (err as { name?: unknown } | null)?.name === "AbortError";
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
  // A share link carries the whole reading; hold live market reads until we
  // know whether opening it succeeds (a broken link falls back to live data).
  const [sharePending, setSharePending] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.location.hash.startsWith("#r1.") || new URLSearchParams(window.location.search).has("report");
  });
  const [market, setMarket] = useState<MarketPayload | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  // Account-level holders from /api/holders. The market read carries
  // CoinGecko's own holder reading; the two are ranked, not raced.
  const [holderRoute, setHolderRoute] = useState<{ data: Concentration | null; note: string | null; settled: boolean }>({
    data: null,
    note: null,
    settled: false,
  });
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const [scenarioOverride, setScenarioOverride] = useState<Scenario | null>(null);
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const [runError, setRunError] = useState<Problem | null>(null);
  const [streamCapacity, setStreamCapacity] = useState<CapacityResult | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [runScenario, setRunScenario] = useState<Scenario | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const marketAbortRef = useRef<AbortController | null>(null);

  // ---- market structure ----------------------------------------------------
  const [marketAttempt, setMarketAttempt] = useState(0);
  // When a rate-limited market read is retried on its own (null: not scheduled).
  const [marketRetryAt, setMarketRetryAt] = useState<number | null>(null);
  const autoRetries = useRef(0);
  useEffect(() => {
    if (!addressValid || sharePending) return;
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
          // The keyless mirror's per-minute budget clears on its own: come
          // back when the server says it will, a few times, without a click.
          const wait = Number(body.error?.retryAfterS);
          if (body.error?.code === "rate_limited" && Number.isFinite(wait) && autoRetries.current < MAX_AUTO_RETRIES) {
            autoRetries.current += 1;
            setMarketRetryAt(Date.now() + Math.max(1, wait) * 1000);
          }
          return;
        }
        autoRetries.current = 0;
        setMarket(body.data as MarketPayload);
        setMarketError(null);
      } catch (err) {
        if (alive && !ctrl.signal.aborted) {
          setMarketError(
            isAbort(err)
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
  }, [mintInput, marketAttempt, addressValid, sharePending]);

  const retryMarket = useCallback(() => {
    setMarketRetryAt(null);
    setMarketLoading(true);
    setMarketError(null);
    setMarketAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (marketRetryAt === null) return;
    const t = setTimeout(retryMarket, Math.max(0, marketRetryAt - Date.now()));
    return () => clearTimeout(t);
  }, [marketRetryAt, retryMarket]);

  // Holder fallback starts only once identity is resolved and no shared
  // report is loaded: with a keyed RPC its two reads share the RPC gate with
  // mint verification, and the dossier comes first. It is read once per
  // identity: a reading opening or closing (every Run again) must not
  // re-read it.
  const holdersReadFor = useRef<IdentityPayload | null>(null);
  useEffect(() => {
    if (!addressValid || !identity || sharePending || report || holdersReadFor.current === identity) return;
    let alive = true;
    const ctrl = new AbortController();
    (async () => {
      let next: { data: Concentration | null; note: string | null };
      try {
        const res = await fetchWithTimeout(`/api/holders/${mintInput}`, 30_000, ctrl.signal);
        const body = await res.json();
        next = body.ok
          ? { data: body.data.concentration as Concentration | null, note: body.data.note as string | null }
          : { data: null, note: "Holder data unavailable." };
      } catch (err) {
        next = {
          data: null,
          note: isAbort(err) ? "Holder lookup timed out." : "Holder lookup failed.",
        };
      }
      if (alive && !ctrl.signal.aborted) {
        holdersReadFor.current = identity;
        setHolderRoute({ ...next, settled: true });
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [mintInput, addressValid, identity, report, sharePending]);

  const holders = richer(holderRoute.data, market?.concentration ?? null);
  const holdersNote = holders ? null : (holderRoute.note ?? market?.concentrationNote ?? null);
  // Either source may still produce a reading (the market read carries
  // CoinGecko's distribution, and may be waiting out a rate limit): wait for
  // both before saying none exists.
  const holdersLoading = !holders && (!holderRoute.settled || marketLoading || marketRetryAt !== null);

  // The market read carries CoinGecko's honeypot check; fold it into the
  // identity it describes (the identity read leaves CoinGecko to it).
  const token = useMemo(() => {
    const t = identity?.token ?? null;
    const flag = market?.token?.honeypot;
    return t && t.honeypot === undefined && flag != null ? { ...t, honeypot: flag } : t;
  }, [identity, market]);

  // ---- init: shared report (fragment or ?report=id) or live identity --------
  useEffect(() => {
    if (!addressValid) return;
    let alive = true;
    // leaving the page (or another mint) cancels a verification still in flight
    const ctrl = new AbortController();

    const openStored = (stored: AnalysisReport, id: string | null) => {
      const storedIdentity: IdentityPayload = {
        mint: stored.identity.mint,
        token: stored.identity.token,
        referencePrice: stored.referencePrices.find((p) => p.mint === stored.scenario.collateralMint) ?? null,
      };
      setIdentity(storedIdentity);
      // Keep the stored dossier context for a re-run from this reading (or a
      // stopped re-run), without making live provider reads for it.
      setMarket(
        stored.marketQuality
          ? {
              market: stored.marketQuality,
              token: stored.identity.token
                ? { honeypot: stored.identity.token.honeypot ?? null, gtScore: stored.identity.token.gtScore ?? null }
                : null,
              concentration: stored.concentration,
              concentrationNote: null,
            }
          : null,
      );
      setMarketLoading(false);
      setMarketError(null);
      setMarketRetryAt(null);
      holdersReadFor.current = storedIdentity;
      setHolderRoute({
        data: stored.concentration,
        note: stored.dataCompleteness.missing.find((m) => m.key === "holder-concentration")?.reason ?? null,
        settled: true,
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
      if (sharedId !== null && !/^[a-z0-9]{10,14}$/.test(sharedId)) {
        setReportNotice("That shared link couldn’t be read, so this is the live asset. Run the preflight for a fresh report.");
      } else if (sharedId) {
        try {
          const res = await fetchWithTimeout(`/api/report?id=${sharedId}`, 20_000, ctrl.signal);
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
      if (!alive) return;
      // No stored reading opened: this is a live asset, so its market and
      // holder reads may start now.
      setSharePending(false);

      try {
        const res = await fetchWithTimeout(`/api/mint/${mintInput}`, 30_000, ctrl.signal);
        // a platform error page is HTML, not the route's JSON
        const body = await res.json().catch(() => null);
        if (!alive) return;
        if (!body) {
          setPhase("error");
          setPhaseError({ title: "Couldn’t verify this mint", detail: responseProblem(res.status), retryable: true });
          return;
        }
        if (!body.ok) {
          marketAbortRef.current?.abort();
          setPhase("invalid");
          const code: string | undefined = body.error?.code;
          const kind: string | undefined = body.error?.kind;
          const heldMint: string | undefined = body.error?.mint;
          setPhaseError(
            code === "not_a_mint"
              ? {
                  title: NOT_A_MINT_TITLE[kind ?? ""] ?? "No mint at this address",
                  detail:
                    kind === "token-account" && heldMint
                      ? "It holds one holder’s balance of a token. The preflight reads the token itself, by its mint address."
                      : `${body.error.message} The preflight needs the token’s mint address, which a block explorer shows on the token’s page.`,
                  next:
                    kind === "token-account" && heldMint && isValidSolanaAddress(heldMint)
                      ? { href: `/analyze/${heldMint}`, label: "Preflight the token it holds" }
                      : undefined,
                }
              : code === "not_found"
                ? {
                    title: "No mint at this address",
                    detail:
                      "Solana has no account at this address. Check it was copied in full, and that it is the token’s mint rather than a wallet or a token account.",
                  }
                : code === "invalid_address"
                  ? { title: "That isn’t a Solana mint address", detail: body.error?.message }
                  : // Upstream failures may clear on retry; a wrong address won't.
                    { title: "Couldn’t verify this mint", detail: body.error?.message, retryable: true },
          );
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
            isAbort(err)
              ? "Verification timed out. Try again."
              : err instanceof TypeError
                ? "The network is unavailable. Check your connection and try again."
                : "Something unexpected stopped it. Try again.",
          retryable: true,
        });
        if (!isAbort(err) && !(err instanceof TypeError)) console.error(err);
      }
    })();

    return () => {
      alive = false;
      ctrl.abort();
      abortRef.current?.abort();
    };
  }, [mintInput, addressValid, mintAttempt]);

  const retryIdentity = useCallback(() => {
    setPhase("loading");
    setPhaseError(null);
    setMarketRetryAt(null);
    setMarketLoading(true);
    setMarketError(null);
    setMarketAttempt((n) => n + 1);
    setMintAttempt((n) => n + 1);
    setHolderRoute({ data: null, note: null, settled: false });
  }, []);

  // The URL's scenario is read once, as the page opens. Afterwards the URL
  // only mirrors state and is never read back: re-reading it let the
  // mirror's own write (made before market data arrived) override the
  // ladder fitted to the observed liquidity.
  const [urlParams] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search)));

  /** What the page asks when the reader has changed nothing. */
  const baseScenario = useMemo<Scenario | null>(() => {
    if (!identity) return null;
    return {
      collateralMint: mintInput,
      debtMint: defaultDebtFor(mintInput),
      exposureUsd: 50_000,
      impactConstraintPct: 5,
      ladderUsd: defaultLadder(market?.market.totalReserveUsd ?? null),
      slippageBps: 50,
      engines: ["onchain-dex"],
    };
  }, [identity, market, mintInput]);
  // A scenario carried in the URL (shared or refreshed) takes precedence;
  // fields it leaves out follow the defaults, the fitted ladder included.
  const defaultScenario = useMemo(
    () => (baseScenario && urlParams ? (parseScenarioParams(urlParams, baseScenario) ?? baseScenario) : baseScenario),
    [baseScenario, urlParams],
  );
  const scenario = scenarioOverride ?? defaultScenario;
  const scenarioStale = Boolean(scenario && runScenario && !sameScenario(scenario, runScenario));

  // Mirror a changed scenario into the URL (replaceState — no history spam)
  // so it is shareable and survives a refresh; an unchanged one leaves the
  // address clean. Skipped while a reading is open: a shared one's link
  // lives in the fragment, which a rewrite would drop.
  useEffect(() => {
    if (!scenario || !baseScenario || phase === "report") return;
    const { pathname, search, hash } = window.location;
    const query = sameScenario(scenario, baseScenario) ? "" : `?${scenarioToSearchParams(scenario).toString()}`;
    // a reading's fragment goes with the reading (a new run, or one that
    // could not be opened)
    if (search !== query || hash) window.history.replaceState(null, "", `${pathname}${query}`);
  }, [scenario, baseScenario, phase]);

  // ---- ladder run (NDJSON stream) -------------------------------------------
  /**
   * Run the preflight. `next` lets a caller commit an edit and run in one
   * step (Enter in a field, a preset) without waiting for state to settle.
   */
  const run = useCallback(
    async (next?: Scenario) => {
      const runSc = next ?? scenario;
      if (!runSc || !identity) return;
      // The question asked is pinned: a fitted default that changes later
      // (market data landing after the run started) must not turn the
      // reading into an answer to "your previous question".
      setScenarioOverride(runSc);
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

      try {
        const res = await fetch("/api/ladder", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            ...runSc,
            context: { token, market: market?.market ?? null, concentration: holders },
          }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const errBody = await res.json().catch(() => null);
          setPhase("ready");
          // 4xx: the request was refused (busy, invalid); 5xx: it failed on
          // the way and may clear on a second try.
          setRunError(ladderStartProblem(res.status, errBody?.error?.message));
          return;
        }

        const collected: QuoteRow[] = [];
        let streamPrices: ReferencePrice[] = [];
        let debtDecimals: number | undefined = undefined;
        let streamError: { code: string; message: string } | null = null;
        let streamed: { id: string; report: AnalysisReport } | null = null;
        // The server always emits capacity after the first pass (success, or an
        // intentional abort after repeated failures). Its absence means the
        // stream was cut (e.g. the function hit maxDuration) and the rows are
        // not a finished ladder.
        let sawCapacity = false;
        // A connection dropped mid-run, or a line that arrived damaged: the
        // soundings that landed are still real, so the run continues as a
        // stream cut short rather than as a failure.
        let broken = false;

        try {
          for await (const event of ladderEvents(res.body)) {
            if (event.type === "row") {
              collected.push(event.row);
              setRows([...collected]);
            } else if (event.type === "price") {
              streamPrices = [event.collateral, event.debt];
              if (event.debt.decimals !== undefined) debtDecimals = event.debt.decimals;
            } else if (event.type === "mints") {
              debtDecimals = event.debt.decimals;
            } else if (event.type === "capacity") {
              sawCapacity = true;
              setStreamCapacity(event.capacity);
            } else if (event.type === "report") {
              streamed = { id: event.id, report: event.report };
            } else if (event.type === "error") {
              streamError = { code: event.code, message: event.message };
            }
          }
        } catch (err) {
          if (isAbort(err)) throw err;
          broken = true;
        }
        if (streamError && collected.length === 0) {
          setPhase("ready");
          setRunError({ title: "The quote engine is unavailable", detail: streamError.message });
          return;
        }
        if (broken && collected.length === 0) {
          setPhase("ready");
          setRunError({
            title: "The quote stream was interrupted",
            detail: "It broke off before any quote landed. Run the preflight again.",
          });
          return;
        }
        if (streamError) {
          setRunNotice(`The quote stream stopped after ${plural(collected.length, "sounding")}. The reading reflects partial data.`);
        } else if (broken) {
          setRunNotice(
            `The quote stream was interrupted after ${plural(collected.length, "sounding")}. The reading reflects partial data.`,
          );
        } else if (!sawCapacity) {
          if (collected.length === 0) {
            setPhase("ready");
            setRunError({ title: "The quote stream ended early", detail: "No quotes arrived. Run the preflight again." });
            return;
          }
          setRunNotice(
            `The quote stream ended before the ladder finished (${plural(collected.length, "sounding")}). The reading reflects partial data.`,
          );
        }

        // The run normally ends with its own reading. Only a stream that
        // stopped short assembles one from the rows that did land.
        if (!streamed) {
          const reportRes = await fetch("/api/report", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              scenario: runSc,
              mint: identity.mint,
              debtVerification: debtDecimals !== undefined ? { decimals: debtDecimals } : undefined,
              token,
              market: market?.market ?? null,
              concentration: holders,
              prices: streamPrices,
              rawQuotes: rawQuotesFromRows(collected),
            }),
            signal: ctrl.signal,
          });
          // a platform error page is HTML, not the route's JSON
          const reportBody = await reportRes.json().catch(() => null);
          if (!reportBody?.ok) {
            setPhase("ready");
            // there is no reading for a "partial data" note to qualify
            setRunNotice(null);
            setRunError({
              title: "Couldn’t assemble the reading",
              detail: responseProblem(reportRes.status, reportBody?.error?.message),
            });
            return;
          }
          streamed = { id: reportBody.data.id as string, report: reportBody.data.report as AnalysisReport };
        }
        const { id, report: assembled } = streamed;
        setReport(assembled);
        setReportId(id);
        // Draw what the verdict was computed from: the reading's own rows.
        setRows(assembled.capacity.rows);
        setPhase("report");
        // The reading is assembled — present it. The decision is what the
        // reader waited for.
        setTimeout(scrollToReading, 80);
        // Keep the reading in this history entry, as the same self-contained
        // fragment a shared link carries (it never reaches the server): Back,
        // Forward and reload reopen it instead of a blank question that
        // costs another run.
        const page = window.location.pathname;
        encodeReportFragment(assembled).then((fragment) => {
          if (fragment && window.location.pathname === page) {
            window.history.replaceState(null, "", `${page}${window.location.search}#${fragment}`);
          }
        });
      } catch (err) {
        setPhase("ready");
        if (isAbort(err)) {
          setRunNotice("Run stopped. The soundings shown are partial and no reading was assembled.");
          return;
        }
        if (err instanceof TypeError) {
          setRunError({ title: "The run failed", detail: "The network is unavailable. Check your connection and try again." });
          return;
        }
        // Not a failure the page anticipates: say so plainly, and keep the
        // detail for whoever opens the console.
        console.error(err);
        setRunError({ title: "The run failed", detail: "Something unexpected stopped it. Run the preflight again." });
      }
    },
    [scenario, identity, market, holders, token],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);

  return {
    mint: mintInput,
    addressValid,
    phase,
    phaseError,
    retryIdentity,
    identity,
    token,
    market: market?.market ?? null,
    marketError,
    marketRetryAt,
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
