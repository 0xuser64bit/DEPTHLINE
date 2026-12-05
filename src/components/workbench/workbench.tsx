"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { USDC_MINT } from "@/lib/addr";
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
import { SectionHeader, Spinner, ErrorNote } from "@/components/ui/display";
import { ProvenanceBadge, Badge } from "@/components/ui/badges";
import { ScenarioForm } from "./scenario-form";
import { IdentitySection, HolderSection } from "./identity-section";
import { LadderDisplay } from "./ladder-display";
import { ReportView } from "./report-view";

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

export function Workbench({ mint: mintInput }: { mint: string }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [phaseError, setPhaseError] = useState<{ title: string; detail?: string } | null>(null);
  const [identity, setIdentity] = useState<IdentityPayload | null>(null);
  const [market, setMarket] = useState<MarketPayload | null>(null);

  // user adjustments on top of the derived default scenario
  const [scenarioOverride, setScenarioOverride] = useState<Scenario | null>(null);
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [runProgress, setRunProgress] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ---- identity + market on mount ------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/mint/${mintInput}`);
        const body = await res.json();
        if (!body.ok) {
          if (!alive) return;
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
        if (!alive) return;
        setIdentity(body.data as IdentityPayload);
        setPhase("ready");
        // market + holders after identity paints
        fetch(`/api/market/${mintInput}?ohlcv=1&holders=1`)
          .then((r) => r.json())
          .then((b) => {
            if (alive && b.ok) setMarket(b.data as MarketPayload);
          })
          .catch(() => undefined);
      } catch (err) {
        if (!alive) return;
        setPhase("error");
        setPhaseError({ title: "Could not reach the analysis service", detail: String(err) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [mintInput]);

  // default scenario derived from identity + market; user edits take precedence
  const defaultScenario = useMemo<Scenario | null>(() => {
    if (!identity) return null;
    const reserve = market?.market.totalReserveUsd ?? null;
    return {
      collateralMint: mintInput,
      debtMint: USDC_MINT,
      exposureUsd: 50_000,
      impactConstraintPct: 5,
      ladderUsd: defaultLadder(reserve),
      slippageBps: 50,
      engines: ["onchain-dex"],
    };
  }, [identity, market, mintInput]);
  const scenario = scenarioOverride ?? defaultScenario;
  const setScenario = setScenarioOverride;

  // ---- ladder run (NDJSON stream) -------------------------------------------
  const runLadder = useCallback(async () => {
    if (!scenario || !identity) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPhase("running");
    setRows([]);
    setReport(null);
    setRunProgress("starting…");

    try {
      const res = await fetch("/api/ladder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(scenario),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const errBody = await res.json().catch(() => null);
        setPhase("error");
        setPhaseError({
          title: "Ladder run rejected",
          detail: errBody?.error?.message ?? `HTTP ${res.status}`,
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const collected: QuoteRow[] = [];
      let streamPrices: ReferencePrice[] = [];
      let debtDecimals: number | undefined = undefined;
      let streamError: { code: string; message: string } | null = null;

      // stream until the server closes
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
            const done = collected.filter((r) => r.status !== "failed").length;
            setRunProgress(`${done} of ${scenario.ladderUsd.length * scenario.engines.length} quote targets priced…`);
          } else if (event.type === "price") {
            streamPrices = [event.collateral, event.debt];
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

      setRunProgress("assembling report…");
      // build the report server-side (integrity boundary)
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
          scenario,
          mint: identity.mint,
          debtVerification: debtDecimals !== undefined ? { decimals: debtDecimals } : undefined,
          token: identity.token,
          market: market?.market ?? null,
          concentration: market?.concentration ?? null,
          prices: streamPrices,
          rawQuotes,
        }),
      });
      const reportBody = await reportRes.json();
      if (!reportBody.ok) {
        setPhase("error");
        setPhaseError({ title: "Report assembly failed", detail: reportBody.error?.message });
        return;
      }
      setReport(reportBody.data.report as AnalysisReport);
      setPhase("report");
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setPhase("ready");
        return;
      }
      setPhase("error");
      setPhaseError({ title: "Run failed", detail: String(err) });
    }
  }, [scenario, identity, market]);

  const running = phase === "running";

  if (phase === "loading") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-32">
        <Spinner className="size-5" />
        <p className="text-sm text-paper-dim">verifying mint onchain…</p>
      </div>
    );
  }
  if (phase === "invalid" || phase === "error") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-24">
        <div className="max-w-md">
          <ErrorNote title={phaseError?.title ?? "error"} detail={phaseError?.detail} />
        </div>
        <Link href="/" className="text-xs text-amber hover:underline">
          ← back to search
        </Link>
      </div>
    );
  }
  if (!identity || !scenario) return null;

  return (
    <main className="flex flex-1 flex-col gap-6">
      <IdentitySection
        mint={identity.mint}
        token={identity.token}
        referencePrice={identity.referencePrice}
        market={market?.market ?? null}
      />

      {market?.concentration ? (
        <HolderSection concentration={market.concentration} note={market.concentrationNote} />
      ) : null}

      <section>
        <SectionHeader
          index="02"
          title="Liquidation scenario"
          subtitle="Configure the exposure this asset would back, the debt asset it must unwind into, and the execution cost you would tolerate at liquidation."
        />
        <div className="mt-4">
          <ScenarioForm
            scenario={scenario}
            onChange={setScenario}
            disabled={running}
            totalReserveUsd={market?.market.totalReserveUsd ?? null}
          />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button
            onClick={runLadder}
            disabled={running}
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-amber px-4 text-sm font-medium text-ink-950 transition-colors hover:bg-amber-bright disabled:cursor-not-allowed disabled:opacity-40"
          >
            {running ? <Spinner className="border-ink-950/30 border-t-ink-950" /> : null}
            {running ? "Quoting ladder…" : rows.length > 0 && phase === "ready" ? "Re-run ladder" : "Quote liquidation ladder"}
          </button>
          {running && runProgress ? (
            <span className="num text-xs text-paper-dim">{runProgress}</span>
          ) : null}
          {running ? (
            <button
              onClick={() => abortRef.current?.abort()}
              className="text-xs text-paper-mute hover:text-fail"
            >
              abort
            </button>
          ) : null}
        </div>
      </section>

      <LadderDisplay
        rows={rows}
        scenario={scenario}
        running={running}
        report={report}
        onOpenReport={phase === "ready" && rows.length > 0 ? runLadder : undefined}
      />

      {phase === "report" && report ? (
        <ReportView report={report} />
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-ink-700 pt-4 text-[11px] text-paper-mute">
        <span>provenance legend:</span>
        <ProvenanceBadge provenance={{ kind: "onchain", source: "helius", retrievedAt: 0 }} />
        <ProvenanceBadge provenance={{ kind: "coingecko", endpoint: "x", plan: "analyst", retrievedAt: 0 }} />
        <ProvenanceBadge provenance={{ kind: "jupiter", endpoint: "x", plan: "free-key", retrievedAt: 0 }} />
        <ProvenanceBadge provenance={{ kind: "derived", spec: "—" }} />
        <ProvenanceBadge provenance={{ kind: "user" }} />
        <ProvenanceBadge provenance={{ kind: "unavailable", reason: "x" }} />
        <Badge tone="neutral">hover a badge for detail</Badge>
      </div>
    </main>
  );
}
