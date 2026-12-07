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

/**
 * RecentPreflights — the assets you were screening, remembered locally.
 * Backed by useSyncExternalStore so SSR renders empty and hydration is clean.
 */
export function RecentPreflights() {
  const entries: RecentEntry[] = useSyncExternalStore(subscribeRecents, recentsSnapshot, recentsServerSnapshot);

  if (entries.length === 0) return null;

  return (
    <div className="mt-6 border-t border-rule pt-4">
      <span className="label">Recent preflights</span>
      <div className="mt-2 flex flex-wrap gap-2">
        {entries.map((e) => (
          <Link
            key={e.mint}
            href={`/analyze/${e.mint}`}
            className="group flex items-center gap-2 border border-rule bg-panel-2 px-2.5 py-1.5 transition-colors hover:border-signal/50"
          >
            <span className="num text-[11.5px] font-medium text-ink-dim group-hover:text-ink">
              {e.symbol ?? `${e.mint.slice(0, 4)}…${e.mint.slice(-4)}`}
            </span>
            <span className="num text-[10px] text-ink-faint">{relTime(e.at)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * RememberPreflight — mounted on the analyze page. Records the visited asset
 * once its identity resolves so recents carry a human-readable label.
 */
export function RememberPreflight({
  mint,
  symbol,
  name,
}: {
  mint: string;
  symbol: string | null;
  name: string | null;
}) {
  useEffect(() => {
    if (isValidSolanaAddress(mint)) rememberRecent({ mint, symbol, name });
  }, [mint, symbol, name]);
  return null;
}

function relTime(at: number): string {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}
