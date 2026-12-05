"use client";

import { memo, useMemo } from "react";
import type { MarketQuality, MintVerification, ReferencePrice, TokenIdentity, Concentration } from "@/lib/types";
import { SectionHeader, Stat, Spinner, ErrorNote } from "@/components/ui/display";
import { ProvenanceBadge, Badge } from "@/components/ui/badges";
import { freshnessLabel } from "@/lib/calc/market";
import { formatPct, formatUsd, humanAmount } from "@/lib/calc/amount";

function IdentitySectionImpl({
  mint,
  token,
  referencePrice,
  market,
  marketError,
  marketLoading,
  onRetryMarket,
}: {
  mint: MintVerification;
  token: TokenIdentity | null;
  referencePrice: ReferencePrice | null;
  market: MarketQuality | null;
  marketError: string | null;
  marketLoading: boolean;
  onRetryMarket: () => void;
}) {
  return (
    <section>
      <SectionHeader
        index="01"
        title="Asset verification & market structure"
        subtitle="Onchain facts first. Market data is provider-reported and labeled per datum."
        right={
          token ? (
            <div className="flex items-center gap-2">
              {token.organicScoreLabel ? (
                <Badge tone={token.organicScoreLabel === "high" ? "pass" : token.organicScoreLabel === "medium" ? "amber" : "fail"}>
                  organic: {token.organicScoreLabel}
                </Badge>
              ) : null}
              {token.gtScore !== undefined && token.gtScore !== null ? <Badge>gt_score {Math.round(token.gtScore)}</Badge> : null}
            </div>
          ) : (
            <Badge tone="fail">no token metadata source</Badge>
          )
        }
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="panel px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {token?.icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={token.icon} alt="" width={40} height={40} className="size-10 rounded-md border border-ink-600" referrerPolicy="no-referrer" />
              ) : null}
              <div>
                <div className="flex items-baseline gap-2">
                  <h3 className="font-display text-2xl text-paper">{token?.symbol ?? "unknown"}</h3>
                  {token && token.name && token.name.toLowerCase() !== token.symbol.toLowerCase() ? (
                    <span className="text-sm text-paper-dim">{token.name}</span>
                  ) : null}
                </div>
                <p className="addr mt-0.5 break-all text-[11px] text-paper-mute">{mint.address}</p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              {token ? <ProvenanceBadge provenance={token.provenance} /> : null}
              <ProvenanceBadge provenance={mint.provenance} />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="program" value={mint.program} provenance={mint.provenance} />
            <Stat label="decimals" value={String(mint.decimals)} provenance={mint.provenance} />
            <Stat
              label="supply"
              value={formatSupply(mint.supplyRaw, mint.decimals)}
              provenance={mint.provenance}
            />
            <Stat
              label="mint authority"
              value={mint.mintAuthority ? "present" : "none"}
              tone={mint.mintAuthority ? "amber" : "pass"}
              title={mint.mintAuthority ?? "no mint authority"}
              provenance={mint.provenance}
            />
            <Stat
              label="freeze authority"
              value={mint.freezeAuthority ? "present" : "none"}
              tone={mint.freezeAuthority ? "fail" : "pass"}
              title={mint.freezeAuthority ?? "no freeze authority"}
              provenance={mint.provenance}
            />
            <Stat
              label="reference price"
              value={referencePrice ? `$${trimNum(referencePrice.usdPrice, 6)}` : "—"}
              provenance={referencePrice ? { kind: "jupiter", endpoint: "/price/v3", plan: referencePrice.plan ?? "keyless", retrievedAt: referencePrice.retrievedAt } : { kind: "unavailable", reason: "price v3 returned nothing" }}
            />
          </div>
        </div>

        <div className="panel px-5 py-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-medium tracking-[0.08em] text-paper-mute uppercase">Market structure</h4>
            {!market && marketLoading ? <Spinner className="size-3" /> : null}
          </div>
          {!market && marketError ? (
            <div className="mt-3 space-y-2">
              <ErrorNote title="Market structure unavailable" detail={marketError} />
              <button onClick={onRetryMarket} className="text-xs text-amber hover:underline">
                retry market data →
              </button>
            </div>
          ) : !market ? (
            <div className="mt-3 space-y-2" aria-label="loading market structure">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-8 animate-pulse rounded bg-ink-700/40" />
              ))}
            </div>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Stat
                  label="deduped pools"
                  value={market.dataGaps.includes("pool-list-truncated-to-first-page") ? `${market.pools.length}+` : String(market.pools.length)}
                  title="pool addresses deduped across endpoints (no double-counting); + means the first pools page was full and more may exist"
                  provenance={market.pools[0]?.provenance}
                />
                <Stat
                  label="reserve liquidity"
                  value={formatUsd(market.totalReserveUsd, 0)}
                  unit="USD"
                  title="Σ reserve_in_usd over deduped pools — pool-side TVL, NOT executable size"
                  provenance={market.pools[0]?.provenance ?? { kind: "unavailable", reason: "no pools" }}
                />
                <Stat
                  label="volume 24h (sum)"
                  value={formatUsd(market.volumeUsd24h, 0)}
                  unit="USD"
                  provenance={market.pools[0]?.provenance}
                />
                <Stat
                  label="realized vol (annualized)"
                  value={market.volatility.annualizedParkinson !== null ? formatPct(market.volatility.annualizedParkinson * 100, 0) : "insufficient"}
                  title="Parkinson estimator from daily pool OHLCV"
                  provenance={market.volatility.provenance}
                />
              </div>
              <PoolBars market={market} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** Memoized: ladder streaming re-renders the workbench per quote row;
 *  this section's inputs only change on identity/market load. */
export const IdentitySection = memo(IdentitySectionImpl);

function PoolBars({ market }: { market: MarketQuality }) {
  const top = market.pools.slice(0, 6);
  const max = Math.max(...top.map((p) => p.reserveUsd), 1);
  return (
    <div className="mt-4 space-y-1.5">
      <div className="flex items-center justify-between text-[10px] tracking-[0.08em] text-paper-mute uppercase">
        <span>top pools by reserve</span>
        <ProvenanceBadge provenance={market.pools[0]?.provenance ?? { kind: "unavailable", reason: "none" }} />
      </div>
      {top.map((p) => (
        <div key={p.address} className="flex items-center gap-2 text-[11px]">
          <span className="w-24 shrink-0 truncate text-paper-dim">{p.dex}</span>
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-700">
            <div
              className="h-full rounded-full bg-amber/60"
              style={{ width: `${Math.max(2, (p.reserveUsd / max) * 100)}%` }}
            />
          </div>
          <span className="num w-20 shrink-0 text-right text-paper-dim">{formatUsd(p.reserveUsd, 0)}</span>
          <a
            href={`https://www.geckoterminal.com/solana/pools/${p.address}`}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 text-paper-mute hover:text-amber"
            aria-label={`open ${p.dex} pool on GeckoTerminal`}
            title="open on GeckoTerminal"
          >
            ↗
          </a>
        </div>
      ))}
      {market.pools.length > 6 ? (
        <p className="text-[10.5px] text-paper-mute">+{market.pools.length - 6} smaller pools</p>
      ) : null}
    </div>
  );
}

function formatSupply(supplyRaw: string, decimals: number): string {
  // humanAmount handles decimals=0 correctly (the old local slicing
  // rendered a 42-unit supply as "0.42").
  try {
    return formatUsd(humanAmount(BigInt(supplyRaw), decimals), 0);
  } catch {
    return supplyRaw;
  }
}

function trimNum(n: number, d: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: d });
}

function HolderSectionImpl({ concentration, note, loading }: { concentration: Concentration | null; note: string | null; loading?: boolean }) {
  const age = useMemo(
    () =>
      freshnessLabel(
        concentration?.provenance.kind === "onchain" || concentration?.provenance.kind === "coingecko" || concentration?.provenance.kind === "jupiter"
          ? concentration.provenance.retrievedAt
          : 0,
      ),
    [concentration],
  );
  if (!concentration) {
    if (loading) {
      return (
        <div className="panel-inset px-4 py-3" aria-label="loading holder concentration">
          <div className="flex items-center gap-2 text-xs text-paper-dim">
            <Spinner className="size-3" /> fetching holder snapshot…
          </div>
          <div className="mt-2 space-y-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-4 animate-pulse rounded bg-ink-700/40" />
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="panel-inset px-4 py-3 text-xs text-paper-dim">
        <div className="flex items-center justify-between gap-2">
          <span>Holder concentration unavailable</span>
          <ProvenanceBadge provenance={{ kind: "unavailable", reason: note ?? "no source" }} />
        </div>
        <p className="mt-1 text-[11px] text-paper-mute">{note ?? "no holder data source responded."}</p>
      </div>
    );
  }
  const top = concentration.accounts.slice(0, 8);
  const max = Math.max(...top.map((h) => h.sharePct), 0.01);
  return (
    <div className="panel-inset px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-paper-dim">
          Top accounts ({concentration.basis === "token-accounts" ? "token accounts" : "coinGecko holders"})
          <span className="ml-2 text-paper-mute">· {age}</span>
        </span>
        <ProvenanceBadge provenance={concentration.provenance} />
      </div>
      <div className="mt-2 space-y-1">
        {top.map((h) => (
          <div key={h.address} className="flex items-center gap-2 text-[11px]">
            <span className="addr w-40 truncate text-paper-mute" title={h.address}>
              {h.address.slice(0, 4)}…{h.address.slice(-4)}
            </span>
            {h.walletTag ? <Badge tone="route">{h.walletTag}</Badge> : null}
            <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-700">
              <div className="h-full rounded-full bg-route/50" style={{ width: `${Math.max(1.5, (h.sharePct / max) * 100)}%` }} />
            </div>
            <span className="num w-14 shrink-0 text-right text-paper-dim">{h.sharePct.toFixed(2)}%</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-paper-mute">
        Account-level distribution — multiple accounts can belong to one entity; vaults and exchange
        custody are not separable here. A floor on concentration, never an accusation.
      </p>
    </div>
  );
}

export const HolderSection = memo(HolderSectionImpl);
