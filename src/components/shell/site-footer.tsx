import Link from "next/link";
import { DepthMark } from "@/components/brand";
import { CONTAINER } from "./site-header";
import { cn } from "@/lib/cn";

/**
 * Footer: what the data is, where it comes from, and what Depthline will
 * never do. The attribution is a CoinGecko free-tier requirement and a
 * promise to the reader, so it is written out, not iconised.
 */
export function SiteFooter() {
  return (
    <footer className="no-print mt-auto border-t border-line">
      <div className={cn(CONTAINER, "grid gap-8 py-10 sm:grid-cols-[1.2fr_1fr_1fr] sm:gap-10")}>
        <div className="max-w-xs">
          <div className="flex items-center gap-2">
            <DepthMark className="size-5" />
            <span className="title-wide text-sm font-semibold text-ink">Depthline</span>
          </div>
          <p className="mt-3 text-sm text-ink-3">
            Collateral preflight for Solana lending. Analysis infrastructure, not financial advice.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-ink">Data</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-3">
            <li>
              Data provided by{" "}
              <a className="link" href="https://www.coingecko.com" target="_blank" rel="noreferrer">
                CoinGecko
              </a>
            </li>
            <li>
              Quotes and prices from{" "}
              <a className="link" href="https://jup.ag" target="_blank" rel="noreferrer">
                Jupiter
              </a>
            </li>
            <li>Onchain facts from Solana RPC</li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-ink">Read-only</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-3">
            <li>No wallet, no signing, no transactions</li>
            <li>
              Every formula is in the{" "}
              <Link className="link" href="/method">
                method reference
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
