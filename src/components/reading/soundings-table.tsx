"use client";

import { useEffect, useMemo, useState } from "react";
import type { QuoteRow, Scenario } from "@/lib/types";
import { formatCents, formatPctFixed, formatUsd } from "@/lib/calc/amount";
import { freshnessLabel, QUOTE_STALE_MS } from "@/lib/calc/market";
import { Tag } from "@/components/ui/tag";
import { ClockIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * Every sounding as a row: what was offered, what came back, what it cost.
 * Sorted by size so the table reads like the profile above it, left to
 * right. Fixed layout: rows streaming in never resize a column under the
 * reader. The size column stays pinned while the rest scrolls on narrow
 * screens.
 */
export function SoundingsTable({ rows, scenario }: { rows: QuoteRow[]; scenario: Scenario }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => a.sizeUsd - b.sizeUsd || (a.engine === b.engine ? 0 : a.engine === "onchain-dex" ? -1 : 1)),
    [rows],
  );
  const bothLanes = new Set(rows.map((r) => r.engine)).size > 1;
  const refined = (r: QuoteRow) => !scenario.ladderUsd.includes(r.sizeUsd);
  const quotedCount = rows.filter((r) => r.status === "quoted").length;

  return (
    <section aria-labelledby="soundings-h">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="soundings-h" className="title-wide text-xl font-semibold text-ink">
          Soundings
        </h2>
        <p className="text-sm text-ink-3">
          <span className="tnum">
            {quotedCount} of {rows.length}
          </span>{" "}
          quotes landed. Execution cost is the reference value minus what the quote returns.
        </p>
      </div>
      <div
        className="soundings-scroll scroll-thin mt-4 overflow-x-auto rounded-lg border border-line bg-sheet"
        tabIndex={0}
        role="region"
        aria-label="Soundings table, scrolls sideways"
      >
        <table className="soundings-table w-full min-w-[1040px] table-fixed text-left text-sm tnum">
          <caption className="sr-only">
            One row per sale size and lane, smallest first. Limit: {scenario.impactConstraintPct}% execution cost.
          </caption>
          <colgroup>
            <col className="w-[8.5rem]" />
            {bothLanes ? <col className="w-[7.5rem]" /> : null}
            <col className="w-[7.5rem]" />
            <col className="w-[7.5rem]" />
            <col className="w-[10rem]" />
            <col className="w-[6rem]" />
            <col className="w-[6.5rem]" />
            <col className="w-[7.5rem]" />
            <col />
          </colgroup>
          <thead>
            <tr className="border-b border-line text-xs text-ink-3">
              <Th sticky>Sale size</Th>
              {bothLanes ? <Th>Lane</Th> : null}
              <Th right>Reference value</Th>
              <Th right>Received</Th>
              <Th right>Execution cost</Th>
              <Th>Limit</Th>
              <Th right title="Jupiter’s own price-impact metric. Shown for reference, never added to execution cost.">
                Jupiter impact
              </Th>
              <Th right title="The minimum the quote allows, given your slippage bound">
                Worst case
              </Th>
              <Th>Route</Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const quoted = r.status === "quoted" && r.shortfallPct !== undefined;
              const pass = quoted && (r.shortfallPct as number) <= scenario.impactConstraintPct;
              const stale = now - r.quoteAt > QUOTE_STALE_MS;
              const venues = [...new Set((r.legs ?? []).map((l) => l.label))];
              const bg = quoted && !pass ? OVER_BG : "bg-sheet";
              return (
                <tr key={`${r.engine}-${r.sizeUsd}-${r.quoteAt}`} className={cn("border-b border-line last:border-b-0", bg)}>
                  <td className={cn("sticky left-0 z-[1] px-4 py-2.5 whitespace-nowrap", bg)}>
                    <span className="font-medium text-ink">{formatUsd(r.sizeUsd, 0)}</span>
                    {refined(r) ? (
                      <span className="hydro ml-1.5 text-xs text-ink-3" title="Added by bisection to pin the cliff">
                        refined
                      </span>
                    ) : null}
                    {stale ? (
                      <span
                        className="ml-1.5 inline-flex translate-y-0.5 text-caution"
                        title={`Quoted ${freshnessLabel(r.quoteAt, now)}: prices may have moved`}
                      >
                        <ClockIcon size={14} />
                        <span className="sr-only">Quoted {freshnessLabel(r.quoteAt, now)}</span>
                      </span>
                    ) : null}
                  </td>
                  {bothLanes ? (
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2 truncate text-ink-2">
                        {r.engine === "onchain-dex" ? (
                          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ink" />
                        ) : (
                          <span aria-hidden="true" className="size-2 shrink-0 rotate-45 bg-rfq" />
                        )}
                        {r.engine === "onchain-dex" ? "Onchain" : r.router && r.router !== "metis" ? `RFQ, ${r.router}` : "Aggregated"}
                      </span>
                    </td>
                  ) : null}
                  <td className="px-4 py-2.5 text-right text-ink-2">{formatCents(r.referenceOutputUsd)}</td>
                  <td className="px-4 py-2.5 text-right text-ink-2">{formatCents(r.outputUsd)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    {quoted ? (
                      <>
                        {r.shortfallUsd !== undefined && Number.isFinite(r.shortfallUsd) ? (
                          <span className="mr-2 text-xs text-ink-3">{formatCents(r.shortfallUsd)}</span>
                        ) : null}
                        <span className={cn("font-semibold", pass ? "text-ink" : "text-hazard")}>
                          {formatPctFixed(r.shortfallPct as number)}
                        </span>
                      </>
                    ) : (
                      <span className="text-ink-4">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {!quoted ? (
                      <Tag tone="hazard">{r.status === "no_route" ? "No route" : "Failed"}</Tag>
                    ) : pass ? (
                      <Tag tone="cover">Within</Tag>
                    ) : (
                      <Tag tone="hazard">Over</Tag>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right text-ink-3">
                    {r.apiPriceImpactPct != null ? formatPctFixed(r.apiPriceImpactPct * 100) : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right text-ink-3">{formatCents(r.worstCaseUsd)}</td>
                  <td className="px-4 py-2.5">
                    {quoted && venues.length ? (
                      <span
                        className="block truncate text-ink-2"
                        title={(r.legs ?? []).map((l) => `${l.label} ${l.percent}%`).join(", ")}
                      >
                        {venues.join(", ")}
                      </span>
                    ) : (
                      <span className="block truncate text-ink-3" title={r.error}>
                        {r.error ?? (r.status === "no_route" ? "No route returned" : "—")}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Over-limit rows carry a wash; the pinned cell needs it as an opaque colour. */
const OVER_BG = "bg-[color-mix(in_oklab,var(--hazard-wash)_55%,var(--sheet))]";

function Th({
  children,
  right = false,
  sticky = false,
  title,
}: {
  children: React.ReactNode;
  right?: boolean;
  sticky?: boolean;
  title?: string;
}) {
  return (
    <th
      scope="col"
      title={title}
      className={cn("px-4 py-2.5 font-medium", right && "text-right", sticky && "sticky left-0 z-[1] bg-sheet")}
    >
      {children}
    </th>
  );
}
