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
import { SAMPLES } from "@/lib/samples";
import { ClockIcon } from "@/components/ui/icons";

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
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {recents.slice(0, 6).map((e) => (
              <li key={e.mint}>
                <Link
                  href={`/analyze/${e.mint}`}
                  className="group flex h-9 items-center gap-2 rounded-full border border-line-2 bg-sheet pr-3.5 pl-3 text-sm transition-colors duration-150 hover:border-ink-4"
                >
                  <ClockIcon size={14} className="text-ink-4" />
                  <span className="font-semibold text-ink">{e.symbol ?? `${e.mint.slice(0, 4)}…${e.mint.slice(-4)}`}</span>
                  <span className="text-ink-3 tnum">{relTime(e.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {examples.length ? (
        <div>
          <h2 className="text-sm font-medium text-ink-2">{recents.length ? "Or try an example" : "Try an example"}</h2>
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {examples.map((s) => (
              <li key={s.mint}>
                <Link
                  href={`/analyze/${s.mint}`}
                  className="group flex h-9 items-center gap-2 rounded-full border border-line-2 bg-sheet px-3.5 text-sm transition-colors duration-150 hover:border-ink-4"
                >
                  <span className="font-semibold text-ink">{s.symbol}</span>
                  <span className="text-ink-3">{s.note}</span>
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
