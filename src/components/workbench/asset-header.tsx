"use client";

import { useEffect, useRef, useState } from "react";
import type { MintVerification, ReferencePrice, TokenIdentity } from "@/lib/types";
import { CONTAINER } from "@/components/shell/site-header";
import { Tag, SourceMark } from "@/components/ui/tag";
import { CheckIcon, CopyIcon, ExternalIcon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * The asset, identified. Symbol and name as the provider reports them, the
 * mint address (the only identity that can't be spoofed) with copy and an
 * explorer link, the reference price every execution cost is measured
 * against, and tags for the onchain facts a curator checks first.
 */
export function AssetHeader({
  mint,
  token,
  referencePrice,
}: {
  mint: MintVerification;
  token: TokenIdentity | null;
  referencePrice: ReferencePrice | null;
}) {
  const symbol = token?.symbol?.trim() || null;
  const name = token?.name?.trim() || null;
  const showName = name && (!symbol || name.toLowerCase() !== symbol.toLowerCase());

  return (
    <section aria-labelledby="asset-title" className="border-b border-line bg-sheet">
      <div className={cn(CONTAINER, "flex flex-wrap items-start justify-between gap-x-10 gap-y-6 py-7 sm:py-9 print:py-3")}>
        <div className="flex min-w-0 flex-[1_1_22rem] items-start gap-4 sm:gap-5">
          <TokenIcon src={token?.icon} symbol={symbol} />
          <div className="min-w-0 flex-1">
            <h1 id="asset-title" className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="sr-only">Collateral preflight for </span>
              <span className="title-wide truncate text-3xl font-semibold text-ink sm:text-4xl">
                {symbol ?? "Unnamed token"}
              </span>
              {showName ? <span className="truncate text-lg text-ink-3">{name}</span> : null}
            </h1>
            <MintAddress address={mint.address} />
            <AssetTags mint={mint} token={token} />
          </div>
        </div>

        <div className="max-sm:flex max-sm:w-full max-sm:items-baseline max-sm:gap-3 max-sm:border-t max-sm:border-line max-sm:pt-4 sm:min-w-[11rem] sm:text-right">
          <p className="text-sm text-ink-3">Reference price</p>
          <p className="text-2xl font-semibold text-ink tnum sm:mt-1">
            {referencePrice ? formatPrice(referencePrice.usdPrice) : "Unavailable"}
          </p>
          <SourceMark
            className="sm:mt-1.5"
            provenance={
              referencePrice
                ? {
                    kind: "jupiter",
                    endpoint: referencePrice.endpoint ?? "/price/v3",
                    plan: referencePrice.plan ?? "keyless",
                    retrievedAt: referencePrice.retrievedAt,
                  }
                : { kind: "unavailable", reason: "Jupiter returned no price for this mint" }
            }
          />
        </div>
      </div>
    </section>
  );
}

function MintAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable — the address stays selectable */
    }
  };

  return (
    <div className="mt-2 flex min-w-0 items-center gap-1">
      <span className="addr min-w-0 truncate text-sm text-ink-2 select-all" title={address}>
        <span className="sm:hidden">
          {address.slice(0, 6)}…{address.slice(-6)}
        </span>
        <span className="hidden sm:inline">{address}</span>
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Mint address copied" : "Copy mint address"}
        className={buttonClass({ variant: "ghost", size: "sm", iconOnly: true, className: "no-print text-ink-3" })}
      >
        {copied ? <CheckIcon className="text-cover" /> : <CopyIcon />}
      </button>
      <a
        href={`https://solscan.io/token/${address}`}
        target="_blank"
        rel="noreferrer"
        aria-label="Open this mint on Solscan (opens in a new tab)"
        title="Open on Solscan"
        className={buttonClass({ variant: "ghost", size: "sm", iconOnly: true, className: "no-print text-ink-3" })}
      >
        <ExternalIcon />
      </a>
      <span role="status" className="sr-only">
        {copied ? "Mint address copied" : ""}
      </span>
    </div>
  );
}

/** Only the facts worth a glance: authorities, program, provider flags. */
function AssetTags({ mint, token }: { mint: MintVerification; token: TokenIdentity | null }) {
  const tags: React.ReactNode[] = [];
  if (!mint.mintAuthority && !mint.freezeAuthority) {
    tags.push(
      <Tag key="auth" tone="cover" title="Neither a mint nor a freeze authority is set on this mint">
        No mint or freeze authority
      </Tag>,
    );
  } else {
    if (mint.freezeAuthority) {
      tags.push(
        <Tag key="freeze" tone="hazard" title={`Freeze authority: ${mint.freezeAuthority}`}>
          Freeze authority set
        </Tag>,
      );
    }
    if (mint.mintAuthority) {
      tags.push(
        <Tag key="mint" tone="caution" title={`Mint authority: ${mint.mintAuthority}`}>
          Mint authority set
        </Tag>,
      );
    }
  }
  if (mint.program === "token-2022") {
    tags.push(
      <Tag key="prog" title="Token-2022 program: extensions can change transfer behaviour">
        Token-2022
      </Tag>,
    );
  } else if (mint.program !== "spl-token") {
    tags.push(
      <Tag key="prog" tone="caution" title={`Owner program: ${mint.program}`}>
        Unrecognised program
      </Tag>,
    );
  }
  if (token?.honeypot) {
    tags.push(
      <Tag key="honeypot" tone="hazard" title="CoinGecko flags this token as a honeypot">
        Honeypot flag
      </Tag>,
    );
  }
  if (token?.organicScoreLabel) {
    const tone = token.organicScoreLabel === "high" ? "cover" : token.organicScoreLabel === "low" ? "caution" : "neutral";
    tags.push(
      <Tag key="organic" tone={tone} title="Jupiter’s organic activity score: how much trading looks like real users">
        Organic activity {token.organicScoreLabel}
      </Tag>,
    );
  }
  if (!token) {
    tags.push(
      <Tag key="meta" tone="caution" title="No provider returned a symbol, name or icon">
        No token metadata
      </Tag>,
    );
  }
  return <div className="mt-3.5 flex flex-wrap gap-1.5">{tags}</div>;
}

/** Remote icon with an honest fallback: a broken URL shows the initial, not a broken image. */
function TokenIcon({ src, symbol }: { src?: string; symbol: string | null }) {
  const [failed, setFailed] = useState(false);
  const cls = "size-12 shrink-0 rounded-full sm:size-14";
  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className={cn(cls, "flex items-center justify-center bg-sea-wash text-lg font-semibold text-sea-ink")}
      >
        {(symbol ?? "?").slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={56}
      height={56}
      className={cn(cls, "bg-sheet-2 object-cover ring-1 ring-line")}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function formatPrice(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n >= 1000) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  return `$${n.toLocaleString("en-US", { maximumSignificantDigits: 4 })}`;
}
