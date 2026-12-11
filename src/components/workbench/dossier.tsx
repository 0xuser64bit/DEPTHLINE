"use client";

import { useEffect, useState } from "react";
import type { AnalysisReport, Concentration, MarketQuality, MintVerification, Provenance } from "@/lib/types";
import { formatNumber, formatPct, formatUsd, humanAmount } from "@/lib/calc/amount";
import { SOURCE_LABEL, SourceGlyph, SourceMark, Tag, sourceDetail } from "@/components/ui/tag";
import { Button } from "@/components/ui/button";
import { ExternalIcon, RetryIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { plural } from "@/lib/plural";

/**
 * The dossier: what is known about the asset before (and alongside) the
 * reading. Onchain facts first — checkable on any explorer — then market
 * structure and holders as providers report them. Provenance is stated once
 * per group; values only carry their own mark where they differ.
 *
 * When a reading is on the page the dossier shows the reading's own
 * snapshot, so the facts beside a verdict are the facts it was built on.
 */
export function Dossier({
  mint,
  market,
  marketLoading,
  marketError,
  marketRetryAt,
  onRetryMarket,
  holders,
  holdersNote,
  holdersLoading,
  report,
}: {
  mint: MintVerification;
  market: MarketQuality | null;
  marketLoading: boolean;
  marketError: string | null;
  /** when a rate-limited read will be retried on its own */
  marketRetryAt: number | null;
  onRetryMarket: () => void;
  holders: Concentration | null;
  holdersNote: string | null;
  holdersLoading: boolean;
  report: AnalysisReport | null;
}) {
  const m = report ? report.marketQuality : market;
  const h = report ? report.concentration : holders;
  return (
    <aside aria-labelledby="dossier-h" className="space-y-4">
      <h2 id="dossier-h" className="sr-only">
        Asset dossier
      </h2>
      <Group title="Onchain" provenance={mint.provenance}>
        <Facts>
          <Fact term="Token program" value={mint.program === "spl-token" ? "SPL Token" : mint.program === "token-2022" ? "Token-2022" : mint.program} />
          <Fact term="Decimals" value={String(mint.decimals)} />
          <Fact term="Supply" value={formatSupply(mint.supplyRaw, mint.decimals)} />
          <Fact
            term="Mint authority"
            value={mint.mintAuthority ? short(mint.mintAuthority) : "None"}
            title={mint.mintAuthority ?? "No mint authority: supply is fixed"}
            tone={mint.mintAuthority ? "caution" : undefined}
            mono={Boolean(mint.mintAuthority)}
          />
          <Fact
            term="Freeze authority"
            value={mint.freezeAuthority ? short(mint.freezeAuthority) : "None"}
            title={mint.freezeAuthority ?? "No freeze authority: accounts can’t be frozen"}
            tone={mint.freezeAuthority ? "hazard" : undefined}
            mono={Boolean(mint.freezeAuthority)}
          />
        </Facts>
      </Group>

      <MarketGroup
        market={m}
        loading={!report && marketLoading}
        error={report ? null : marketError}
        retryAt={report ? null : marketRetryAt}
        onRetry={onRetryMarket}
        fromReport={Boolean(report)}
      />

      <HolderGroup
        concentration={h}
        note={report ? (report.dataCompleteness.missing.find((m) => m.key === "holder-concentration")?.reason ?? null) : holdersNote}
        loading={!report && holdersLoading}
      />

      <SourcesGroup mint={mint} market={m} holders={h} report={report} />
    </aside>
  );
}

/* ---- market structure --------------------------------------------------- */

function MarketGroup({
  market,
  loading,
  error,
  retryAt,
  onRetry,
  fromReport,
}: {
  market: MarketQuality | null;
  loading: boolean;
  error: string | null;
  retryAt: number | null;
  onRetry: () => void;
  fromReport: boolean;
}) {
  const provenance = market?.pools[0]?.provenance ?? null;
  if (!market) {
    return (
      <Group title="Market" provenance={null} busy={loading}>
        {loading ? (
          <>
            <SkeletonFacts rows={4} />
            <div className="mt-5" aria-hidden="true">
              <div className="flex h-5 items-center">
                <div className="skeleton h-3.5 w-40" />
              </div>
              <SkeletonBars rows={5} className="mt-2.5" />
              <div className="mt-2.5 flex h-[1lh] items-center text-xs">
                <div className="skeleton h-2.5 w-28" />
              </div>
            </div>
            <p className="mt-4 text-xs text-ink-3">{MARKET_FOOTNOTE}</p>
          </>
        ) : (
          <div>
            <p className="text-sm text-ink-2">
              {error ?? (fromReport ? "The reading was taken without market data." : "Market data is unavailable.")}
            </p>
            {retryAt !== null ? <RetryCountdown at={retryAt} /> : null}
            <p className="mt-1 text-sm text-ink-3">The preflight can still run: capacity comes from live quotes.</p>
            {error ? (
              <Button size="sm" className="mt-3" onClick={onRetry}>
                <RetryIcon />
                {retryAt !== null ? "Try now" : "Try again"}
              </Button>
            ) : null}
          </div>
        )}
      </Group>
    );
  }

  const truncated = market.dataGaps.includes("pool-list-truncated-to-first-page");
  const ohlcvFailed = market.dataGaps.includes("ohlcv-unavailable");
  const top = market.pools.slice(0, 5);
  const max = Math.max(...top.map((p) => p.reserveUsd), 1);
  return (
    <Group title="Market" provenance={provenance}>
      <Facts>
        <Fact
          term="Pool reserves"
          value={formatUsd(market.totalReserveUsd, 0)}
          title="Total value locked across deduplicated pools. Reserves are not executable size."
        />
        <Fact term="Volume, 24h" value={formatUsd(market.volumeUsd24h, 0)} />
        <Fact
          term="Realized volatility"
          value={
            market.volatility.annualizedParkinson !== null
              ? `${formatPct(market.volatility.annualizedParkinson * 100, 0)} a year`
              : ohlcvFailed
                ? "Couldn’t be read"
                : "Too little history"
          }
          title={
            ohlcvFailed
              ? "The daily price history couldn’t be read just now. Run the preflight again to include it."
              : `Parkinson estimator over ${market.volatility.candleCount} daily candles`
          }
          source={market.volatility.provenance.kind !== provenance?.kind ? market.volatility.provenance : undefined}
        />
        <Fact term="Pools" value={truncated ? `${market.pools.length}+` : String(market.pools.length)} title={truncated ? "The first page of pools was full; more may exist." : undefined} />
      </Facts>

      {top.length ? (
        <div className="mt-5">
          <h4 className="text-sm font-medium text-ink-2">Largest pools by reserves</h4>
          <ul className="mt-2.5 space-y-2.5">
            {top.map((p) => (
              <li key={p.address}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <a
                    href={`https://www.geckoterminal.com/solana/pools/${p.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="group inline-flex min-w-0 items-center gap-1 text-ink-2 hover:text-sea-ink"
                    title="Open this pool on GeckoTerminal (new tab)"
                    // several pools share a venue: name each by its reserves too
                    aria-label={`${p.dex} pool with ${formatUsd(p.reserveUsd, 0)} in reserves, on GeckoTerminal (opens in a new tab)`}
                  >
                    <span className="truncate">{p.dex}</span>
                    <ExternalIcon size={13} className="shrink-0 text-ink-4 group-hover:text-sea-ink" />
                  </a>
                  <span className="shrink-0 text-ink tnum">{formatUsd(p.reserveUsd, 0)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
                  <div className="h-full rounded-full bg-sea/70" style={{ width: `${Math.max(2, (p.reserveUsd / max) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {market.pools.length > top.length ? (
            <p className="mt-2.5 text-xs text-ink-3">
              {truncated ? "At least " : ""}
              {plural(market.pools.length - top.length, "more pool")}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="mt-4 text-xs text-ink-3">{MARKET_FOOTNOTE}</p>
    </Group>
  );
}

/** "Retrying in 23 s", counting down to a scheduled retry. */
function RetryCountdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [at]);
  const s = Math.max(0, Math.ceil((at - now) / 1000));
  return (
    <p className="mt-1 text-sm text-ink-2 tnum">
      {s > 0 ? `Retrying on its own in ${s} s.` : "Retrying…"}
    </p>
  );
}

/* ---- holders ------------------------------------------------------------ */

function HolderGroup({
  concentration,
  note,
  loading,
}: {
  concentration: Concentration | null;
  note: string | null;
  loading: boolean;
}) {
  if (!concentration) {
    return (
      <Group title="Holders" provenance={null} busy={loading}>
        {loading ? (
          <div aria-hidden="true">
            <SkeletonFacts rows={2} />
            <div className="skeleton mt-3 h-1.5 w-full rounded-full" />
            <div className="mt-4 text-xs">
              {["w-full", "w-full", "w-2/3"].map((w, i) => (
                <div key={i} className="flex h-[1lh] items-center">
                  <div className={cn("skeleton h-2.5", w)} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-2">{note ?? "No holder snapshot is available for this mint."}</p>
        )}
      </Group>
    );
  }
  if (concentration.basis === "coingecko-distribution") {
    return (
      <Group title="Holders" provenance={concentration.provenance}>
        <Facts>
          {concentration.top10SharePct !== null ? (
            <Fact term="Top 10 holders" value={`${formatPct(concentration.top10SharePct, 1)} of supply`} />
          ) : null}
          {concentration.holderCount != null ? (
            <Fact term="Holders" value={formatNumber(concentration.holderCount, 0)} />
          ) : null}
        </Facts>
        {concentration.top10SharePct !== null ? (
          <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
            <div className="h-full rounded-full bg-ink-3/70" style={{ width: `${Math.max(1.5, Math.min(100, concentration.top10SharePct))}%` }} />
          </div>
        ) : null}
        <p className="mt-4 text-xs text-ink-3">
          CoinGecko’s holder distribution, not an account list: exchange and custody wallets count as holders. An
          Analyst key or Helius adds the accounts themselves.
        </p>
      </Group>
    );
  }
  const top = concentration.accounts.slice(0, 6);
  return (
    <Group title="Holders" provenance={concentration.provenance}>
      <Facts>
        {concentration.top5SharePct !== null ? (
          <Fact term="Top 5 accounts" value={`${formatPct(concentration.top5SharePct, 1)} of supply`} />
        ) : null}
        {concentration.top10SharePct !== null ? (
          <Fact term="Top 10 accounts" value={`${formatPct(concentration.top10SharePct, 1)} of supply`} />
        ) : null}
      </Facts>
      <ul className="mt-4 space-y-2.5">
        {top.map((a) => (
          <li key={a.address}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="addr shrink-0 text-xs text-ink-2" title={a.address}>
                  {a.address.slice(0, 4)}…{a.address.slice(-4)}
                </span>
                {a.walletTag ? (
                  <Tag className="h-5 min-w-0 truncate px-2 text-2xs" title={a.walletTag}>
                    <span className="truncate">{a.walletTag}</span>
                  </Tag>
                ) : null}
              </span>
              <span className="shrink-0 text-ink tnum">{formatPct(a.sharePct, 2)}</span>
            </div>
            {/* absolute share of supply: a 2% holder must not look like 100% */}
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]">
              <div className="h-full rounded-full bg-ink-3/70" style={{ width: `${Math.max(1.5, Math.min(100, a.sharePct))}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-3">
        {concentration.basis === "token-accounts" ? "Token accounts, not owners: " : "Holder addresses as CoinGecko labels them: "}
        one entity can hold many accounts and custody balances aren’t separated. Read it as a floor on concentration.
      </p>
    </Group>
  );
}

/* ---- sources ------------------------------------------------------------ */

function SourcesGroup({
  mint,
  market,
  holders,
  report,
}: {
  mint: MintVerification;
  market: MarketQuality | null;
  holders: Concentration | null;
  report: AnalysisReport | null;
}) {
  const items: Provenance[] = [];
  const seen = new Set<string>();
  const add = (p: Provenance | null | undefined) => {
    if (!p) return;
    const key = p.kind === "unavailable" ? `u:${p.reason}` : p.kind;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(p);
  };
  add(mint.provenance);
  add(market?.pools[0]?.provenance);
  add(market?.volatility.provenance);
  add(holders?.provenance);
  for (const f of report?.findings ?? []) for (const e of f.evidence) if (e.provenance.kind !== "unavailable") add(e.provenance);
  const missing = report?.dataCompleteness.missing ?? [];

  return (
    <section aria-labelledby="sources-h" className="rounded-lg border border-line px-5 py-4">
      <h3 id="sources-h" className="text-sm font-semibold text-ink">
        Sources in this view
      </h3>
      <ul className="mt-3 space-y-2.5">
        {items.map((p) => (
          <li key={p.kind === "unavailable" ? p.reason : p.kind} className="flex items-start gap-2.5 text-sm">
            <SourceGlyph kind={p.kind} className="mt-1.5" />
            <span className="min-w-0">
              <span className="font-medium text-ink">{SOURCE_LABEL[p.kind]}</span>
              <span className="block text-xs text-ink-3">{sourceDetail(p)}</span>
            </span>
          </li>
        ))}
        {missing.map((m) => (
          <li key={m.key} className="flex items-start gap-2.5 text-sm">
            <SourceGlyph kind="unavailable" className="mt-1.5" />
            <span className="min-w-0">
              <span className="font-medium text-ink">{humanKey(m.key)}</span>
              <span className="block text-xs text-ink-3">Missing: {m.reason}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---- primitives ----------------------------------------------------------- */

function Group({
  title,
  provenance,
  busy = false,
  children,
}: {
  title: string;
  provenance: Provenance | null;
  busy?: boolean;
  children: React.ReactNode;
}) {
  const id = `dossier-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id} aria-busy={busy || undefined} className="rounded-lg border border-line bg-sheet px-5 py-4">
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <h3 id={id} className="text-base font-semibold text-ink">
          {title}
        </h3>
        {busy ? <Spinner label={`Loading ${title.toLowerCase()}`} /> : provenance ? <SourceMark provenance={provenance} /> : null}
      </div>
      {children}
    </section>
  );
}

function Facts({ children }: { children: React.ReactNode }) {
  return <dl className="divide-y divide-line">{children}</dl>;
}

const MARKET_FOOTNOTE = "Reserves show where liquidity sits, not how much of it executes. The reading measures that.";

/*
 * Loading placeholders built from the loaded cards' own rows, gaps and line
 * heights, so the cards below don't jump when the data lands.
 */
function SkeletonFacts({ rows }: { rows: number }) {
  return (
    <div className="divide-y divide-line" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <div className="flex h-5 items-center">
            <div className="skeleton h-3.5 w-24" />
          </div>
          <div className="flex h-5 items-center">
            <div className="skeleton h-3.5 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SkeletonBars({ rows, className }: { rows: number; className?: string }) {
  return (
    <div className={cn("space-y-2.5", className)} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <div className="flex h-5 items-center justify-between gap-3">
            <div className="skeleton h-3.5 w-20" />
            <div className="skeleton h-3.5 w-14" />
          </div>
          <div className="skeleton mt-1 h-1.5 w-full rounded-full" />
        </div>
      ))}
    </div>
  );
}

function Fact({
  term,
  value,
  title,
  tone,
  mono = false,
  source,
}: {
  term: string;
  value: string;
  title?: string;
  tone?: "caution" | "hazard";
  mono?: boolean;
  source?: Provenance;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
      <dt className="text-sm text-ink-3">{term}</dt>
      <dd
        title={title}
        className={cn(
          "flex min-w-0 items-baseline gap-1.5 text-right text-sm font-medium tnum",
          tone === "caution" ? "text-caution" : tone === "hazard" ? "text-hazard" : "text-ink",
          mono && "addr text-xs",
        )}
      >
        <span className="truncate">{value}</span>
        {source ? <SourceMark provenance={source} compact /> : null}
      </dd>
    </div>
  );
}

function formatSupply(supplyRaw: string, decimals: number): string {
  try {
    return formatNumber(humanAmount(BigInt(supplyRaw), decimals), 0);
  } catch {
    return supplyRaw;
  }
}

function short(a: string): string {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

const KEY_LABEL: Record<string, string> = {
  "token-identity": "Token metadata",
  "pool-discovery": "Pools",
  volatility: "Volatility",
  "holder-concentration": "Holders",
  "executable-quotes": "Executable quotes",
};

function humanKey(key: string): string {
  if (KEY_LABEL[key]) return KEY_LABEL[key];
  const s = key.replace(/[-_]/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
