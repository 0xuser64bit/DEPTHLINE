"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  recentsServerSnapshot,
  recentsSnapshot,
  rememberRecent,
  subscribeRecents,
  type RecentEntry,
} from "@/lib/recents";
import { isValidSolanaAddress } from "@/lib/addr";
import { cn } from "@/lib/cn";
import { SAMPLES } from "@/lib/samples";
import { ChevronRightIcon, ClockIcon } from "@/components/ui/icons";

/* On a phone the start points are a list of full-width rows (pills of
   different widths wrap one per line and look ragged); from sm up they
   are pills on one line. */
const LIST = cn(
  "mt-2.5 divide-y divide-line overflow-hidden rounded-lg border border-line bg-sheet",
  "sm:flex sm:flex-wrap sm:gap-2 sm:divide-y-0 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent",
);
const ITEM = cn(
  "group flex h-12 items-center gap-2 px-4 text-sm transition-colors duration-150 hover:bg-sheet-2",
  "sm:h-9 sm:rounded-full sm:border sm:border-line-2 sm:bg-sheet sm:hover:border-ink-4 sm:hover:bg-sheet",
);
const ROW_CHEVRON = "ml-auto text-ink-4 sm:hidden";

/**
 * Where to start: the reader's own recent preflights when there are any (a
 * curator returns to the assets they were screening), and three examples
 * that cover the regimes a first-time reader should see — a deep book, a
 * concentrated mid-tier, a thin long tail.
 */
export function StartPoints() {
  const recents: RecentEntry[] = useSyncExternalStore(subscribeRecents, recentsSnapshot, recentsServerSnapshot);
  const examples = SAMPLES.filter((s) => !recents.some((r) => r.mint === s.mint));

  return (
    <div className="space-y-5">
      {recents.length ? (
        <div>
          <h2 className="text-sm font-medium text-ink-2">Pick up where you left off</h2>
          <ul className={LIST}>
            {recents.slice(0, 6).map((e) => (
              <li key={e.mint}>
                <Link
                  href={`/analyze/${e.mint}`}
                  className={cn(ITEM, "sm:pr-3.5 sm:pl-3")}
                >
                  <ClockIcon size={14} className="text-ink-4" />
                  <span className="font-semibold text-ink">{e.symbol ?? `${e.mint.slice(0, 4)}…${e.mint.slice(-4)}`}</span>
                  <span className="text-ink-3 tnum">{relTime(e.at)}</span>
                  <ChevronRightIcon size={16} className={ROW_CHEVRON} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {examples.length ? (
        <div>
          <h2 className="text-sm font-medium text-ink-2">{recents.length ? "Or try an example" : "Try an example"}</h2>
          <ul className={LIST}>
            {examples.map((s) => (
              <li key={s.mint}>
                <Link
                  href={`/analyze/${s.mint}`}
                  className={cn(ITEM, "sm:px-3.5")}
                >
                  <span className="font-semibold text-ink">{s.symbol}</span>
                  <span className="text-ink-3">{s.note}</span>
                  <ChevronRightIcon size={16} className={ROW_CHEVRON} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * RememberPreflight — mounted on the analyze page. Records the visited asset
 * once its identity resolves so recents carry a human-readable label.
 */
export function RememberPreflight({ mint, symbol, name }: { mint: string; symbol: string | null; name: string | null }) {
  useEffect(() => {
    if (isValidSolanaAddress(mint)) rememberRecent({ mint, symbol, name });
  }, [mint, symbol, name]);
  return null;
}

function relTime(at: number): string {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
