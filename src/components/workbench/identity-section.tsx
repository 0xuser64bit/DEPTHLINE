"use client";

import { memo, useMemo, useState } from "react";
import type { MarketQuality, MintVerification, ReferencePrice, TokenIdentity, Concentration } from "@/lib/types";
import { SectionHeader, Stat, Spinner, ErrorNote } from "@/components/ui/display";
import { ProvenanceBadge, Badge } from "@/components/ui/badges";
import { freshnessLabel } from "@/lib/calc/market";
import { formatNumber, formatPct, formatUsd, humanAmount } from "@/lib/calc/amount";

/**
 * Station 01 — the asset dossier. Onchain facts lead (they are checkable on any
 * explorer); provider market structure follows, labelled per datum. The
 * holder readout is part of the dossier and renders as the station's third
 * row, passed in by the workbench so its loading state stays coherent there.
 */
function IdentitySectionImpl({
  mint,
  token,
  referencePrice,
  market,
  marketError,
  marketLoading,
  onRetryMarket,
  holders,
}: {
  mint: MintVerification;
  token: TokenIdentity | null;
  referencePrice: ReferencePrice | null;
  market: MarketQuality | null;
  marketError: string | null;
  marketLoading: boolean;
  onRetryMarket: () => void;
  holders?: React.ReactNode;
}) {
  const [addrCopied, setAddrCopied] = useState(false);
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(mint.address);
      setAddrCopied(true);
      setTimeout(() => setAddrCopied(false), 1500);
    } catch {
      /* clipboard unavailable — the address remains selectable */
    }
  };

  return (
    <section>
      <SectionHeader
        index="01"
        title="Asset verification & market structure"
        subtitle="Onchain facts first — verifiable on any explorer. Market data labelled by source."
        right={
          token ? (
            <div className="flex items-center gap-1.5">
              {token.organicScoreLabel ? (
                <Badge tone={token.organicScoreLabel === "high" ? "pass" : token.organicScoreLabel === "medium" ? "signal" : "fail"}>
                  organic {token.organicScoreLabel}
                </Badge>
              ) : null}
              {token.gtScore !== undefined && token.gtScore !== null ? (
                <Badge>gt {Math.round(token.gtScore)}</Badge>
              ) : null}
            </div>
          ) : (
            <Badge tone="fail">no token metadata</Badge>
          )
        }
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        {/* ---- identity sheet ------------------------------------------- */}
        <div className="min-w-0 border border-rule">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule p-4">
            <div className="flex min-w-0 items-start gap-3">
              <TokenIcon src={token?.icon} />
              <div className="min-w-0">
                <div className="flex min-w-0 items-baseline gap-2">
                  <h3 className="truncate text-[20px] font-semibold tracking-tight text-ink">{token?.symbol ?? "unknown"}</h3>
                  {token && token.name && token.name.toLowerCase() !== token.symbol.toLowerCase() ? (
                    <span className="truncate text-[12px] text-ink-dim">{token.name}</span>
                  ) : null}
                </div>
                <div className="mt-1 flex min-w-0 items-center gap-1.5">
                  <p className="addr min-w-0 truncate text-[11px] text-ink-mute" title={mint.address}>
                    {mint.address}
                  </p>
                  <button
                    type="button"
                    onClick={copyAddress}
                    className="label relative shrink-0 px-1 text-[9px] text-ink-faint transition-colors after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] hover:text-signal"
                    aria-label={addrCopied ? "Address copied" : "Copy mint address"}
                  >
                    {addrCopied ? "copied ✓" : "copy"}
                  </button>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {token ? <ProvenanceBadge provenance={token.provenance} /> : null}
              <ProvenanceBadge provenance={mint.provenance} />
            </div>
          </div>

          {/* Hairlines come from the 1px grid gap, so they stay correct at
              both 2 and 3 columns (a 3n+1 border rule breaks at 2 columns). */}
          <div className="grid grid-cols-2 gap-px bg-rule sm:grid-cols-3">
            <SheetCell label="program" value={mint.program} provenance={mint.provenance} />
            <SheetCell label="decimals" value={String(mint.decimals)} provenance={mint.provenance} />
            <SheetCell label="supply" value={formatSupply(mint.supplyRaw, mint.decimals)} provenance={mint.provenance} />
            <SheetCell
              label="mint authority"
              value={mint.mintAuthority ? "present" : "none"}
              tone={mint.mintAuthority ? "signal" : "pass"}
              title={mint.mintAuthority ?? "No mint authority"}
              provenance={mint.provenance}
            />
            <SheetCell
              label="freeze authority"
              value={mint.freezeAuthority ? "present" : "none"}
              tone={mint.freezeAuthority ? "fail" : "pass"}
              title={mint.freezeAuthority ?? "No freeze authority"}
              provenance={mint.provenance}
            />
            <SheetCell
              label="reference price"
              value={referencePrice ? `$${trimNum(referencePrice.usdPrice, 6)}` : "—"}
              provenance={
                referencePrice
                  ? { kind: "jupiter", endpoint: "/price/v3", plan: referencePrice.plan ?? "keyless", retrievedAt: referencePrice.retrievedAt }
                  : { kind: "unavailable", reason: "No Jupiter price returned" }
              }
            />
          </div>
        </div>

        {/* ---- market structure ----------------------------------------- */}
        <div className="min-w-0 border border-rule">
          <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
            <span className="label">market structure</span>
            {!market && marketLoading ? <Spinner className="size-3" /> : null}
          </div>
          {!market && marketError ? (
            <div className="space-y-2 p-4">
              <ErrorNote title="Market data unavailable" detail={marketError} />
              <button type="button" onClick={onRetryMarket} className="label text-signal hover:underline">
                retry market data →
              </button>
            </div>
          ) : !market ? (
            <div className="space-y-3 p-4" role="status" aria-label="Loading market structure">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="scan h-7 border border-rule bg-well" />
              ))}
            </div>
          ) : (
            <div className="p-4">
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Stat
                  label="deduped pools"
                  value={market.dataGaps.includes("pool-list-truncated-to-first-page") ? `${market.pools.length}+` : String(market.pools.length)}
                  title="Unique pools across endpoints. “+” means the first page was full — more may exist."
                  provenance={market.pools[0]?.provenance}
                />
                <Stat
                  label="reserve liquidity"
                  value={formatUsd(market.totalReserveUsd, 0)}
                  title="Total pool reserves (TVL) — not executable size. Capacity comes from live quotes."
                  provenance={market.pools[0]?.provenance ?? { kind: "unavailable", reason: "no pools" }}
                />
                <Stat
                  label="volume 24h"
                  value={formatUsd(market.volumeUsd24h, 0)}
                  provenance={market.pools[0]?.provenance}
                />
                <Stat
                  label="realized vol"
                  value={market.volatility.annualizedParkinson !== null ? formatPct(market.volatility.annualizedParkinson * 100, 0) : "insufficient"}
                  title="Parkinson volatility from daily OHLCV"
                  provenance={market.volatility.provenance}
                />
              </div>
              <PoolBars market={market} />
            </div>
          )}
        </div>

        {/* holder readout — the dossier's third row */}
        {holders ? <div className="lg:col-span-2">{holders}</div> : null}
      </div>
    </section>
  );
}

export const IdentitySection = memo(IdentitySectionImpl);

/** Remote icon with an honest fallback: a broken URL shows “?”, not a broken image. */
function TokenIcon({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center border border-rule-strong text-[11px] text-ink-faint">
        ?
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={36}
      height={36}
      className="size-9 shrink-0 border border-rule-strong"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function SheetCell({
  label,
  value,
  tone,
  title,
  provenance,
}: {
  label: string;
  value: string;
  tone?: "pass" | "fail" | "signal";
  title?: string;
  provenance?: Parameters<typeof ProvenanceBadge>[0]["provenance"];
}) {
  const toneClass =
    tone === "pass" ? "text-pass" : tone === "fail" ? "text-fail" : tone === "signal" ? "text-signal-bright" : "text-ink";
  return (
    <div className="min-w-0 bg-canvas p-3">
      <div className="flex items-center justify-between gap-1.5">
        <span className="label min-w-0 truncate">{label}</span>
        {provenance ? <ProvenanceBadge provenance={provenance} /> : null}
      </div>
      <div title={title} className={`num mt-1 truncate text-[13.5px] font-medium ${toneClass}`}>
        {value}
      </div>
    </div>
  );
}

function PoolBars({ market }: { market: MarketQuality }) {
  const top = market.pools.slice(0, 6);
  const max = Math.max(...top.map((p) => p.reserveUsd), 1);
  return (
    <div className="mt-4 border-t border-rule pt-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label">top pools by reserve</span>
        <ProvenanceBadge provenance={market.pools[0]?.provenance ?? { kind: "unavailable", reason: "none" }} />
      </div>
      <div className="space-y-1.5">
        {top.map((p) => (
          <div key={p.address} className="flex items-center gap-2.5 text-[11px]">
            <span className="w-24 shrink-0 truncate text-ink-dim">{p.dex}</span>
            <div className="h-1.5 min-w-0 flex-1 bg-rule">
              <div className="h-full bg-signal/60" style={{ width: `${Math.max(2, (p.reserveUsd / max) * 100)}%` }} />
            </div>
            <span className="num w-20 shrink-0 text-right text-ink-dim">{formatUsd(p.reserveUsd, 0)}</span>
            <a
              href={`https://www.geckoterminal.com/solana/pools/${p.address}`}
              target="_blank"
              rel="noreferrer"
              className="flex size-6 shrink-0 items-center justify-center text-ink-faint hover:text-signal"
              aria-label={`open ${p.dex} pool on GeckoTerminal`}
              title="Open on GeckoTerminal"
            >
              ↗
            </a>
          </div>
        ))}
      </div>
      {market.pools.length > 6 ? (
        <p className="mt-1.5 text-[10.5px] text-ink-mute">+{market.pools.length - 6} more pools</p>
      ) : null}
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

function trimNum(n: number, d: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: d });
}

/**
 * Concentration — a holder readout. Deliberately a floor, not an accusation;
 * the caveat travels with the data.
 */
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
        <div className="border border-rule p-4">
          <div className="flex items-center gap-2 text-[12px] text-ink-dim">
            <Spinner className="size-3" /> Sounding holder snapshot…
          </div>
          <div className="mt-3 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="scan h-4 border border-rule bg-well" />
            ))}
          </div>
        </div>
      );
    }
    return (
      <div className="border border-rule p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="label">holder concentration</span>
          <ProvenanceBadge provenance={{ kind: "unavailable", reason: note ?? "no source" }} />
        </div>
        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-mute">
          {note ?? "Holder snapshot unavailable."}
        </p>
      </div>
    );
  }
  const top = concentration.accounts.slice(0, 8);
  return (
    <div className="border border-rule">
      <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
        <span className="text-[12px] text-ink-dim">
          Top accounts
          <span className="ml-2 text-ink-faint">
            {concentration.basis === "token-accounts" ? "token accounts" : "coingecko holders"} · {age}
          </span>
        </span>
        <ProvenanceBadge provenance={concentration.provenance} />
      </div>
      <div className="space-y-1.5 p-4">
        {top.map((h) => (
          <div key={h.address} className="flex items-center gap-2.5 text-[11px]">
            <span className="addr w-32 shrink-0 truncate text-ink-mute" title={h.address}>
              {h.address.slice(0, 4)}…{h.address.slice(-4)}
            </span>
            {h.walletTag ? (
              <Badge tone="route" className="max-w-[140px] truncate" title={h.walletTag}>
                {h.walletTag}
              </Badge>
            ) : null}
            <div className="h-1.5 min-w-0 flex-1 bg-rule" title={`${h.sharePct.toFixed(2)}% of supply`}>
              {/* absolute share of supply — a 2% holder must not look like 100% */}
              <div className="h-full bg-route/60" style={{ width: `${Math.max(1.5, Math.min(100, h.sharePct))}%` }} />
            </div>
            <span className="num w-14 shrink-0 text-right text-ink-dim">{h.sharePct.toFixed(2)}%</span>
          </div>
        ))}
      </div>
      <p className="border-t border-rule px-4 py-2.5 text-[10.5px] leading-relaxed text-ink-mute">
        Account-level only: one entity can hold many accounts, and vault/custody balances aren’t separated.
        Treat this as a floor on concentration — not an accusation.
      </p>
    </div>
  );
}

export const HolderSection = memo(HolderSectionImpl);
