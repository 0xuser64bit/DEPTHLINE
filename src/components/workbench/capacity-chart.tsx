"use client";

/**
 * The depth profile — DEPTHLINE's signature reading.
 *
 * The product is named for what it measures: depth. This chart is a sounding
 * section across sale size (x, log) against total execution cost (y). The
 * executable *shelf* holds near the reference; somewhere it breaks and drops
 * into the *cliff* past the constraint. That shape — shelf, edge, cliff — is
 * the entire decision, so it is drawn as the centrepiece rather than a chart.
 *
 * Region semantics (screen y grows downward; cost grows upward):
 *   within-constraint  = below the constraint line  → amber, up to the
 *                        observed capacity edge
 *   beyond-constraint  = above the constraint line  → fail, faint
 * The lane redraws with a sweep each time a quote lands — the reading is
 * being taken, live.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { QuoteRow, Scenario } from "@/lib/types";

const PAD = { l: 48, r: 24, t: 24, b: 36 };
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// token hexes (SVG cannot read Tailwind classes)
const C = {
  well: "#040608",
  rule: "#1b232b",
  ruleStrong: "#2c3742",
  ink: "#edf1f4",
  inkDim: "#b6bfc8",
  inkMute: "#8b96a3",
  inkFaint: "#757f8d",
  signal: "#f0a63e",
  signalBright: "#ffc76e",
  pass: "#4fc392",
  fail: "#ec6873",
  route: "#7aa7ec",
};

export function CapacityChart({
  rows,
  scenario,
  maxObservedPassingUsd,
}: {
  rows: QuoteRow[];
  scenario: Scenario;
  maxObservedPassingUsd: number | null;
}) {
  const figureRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(820);
  useIsoLayoutEffect(() => {
    const el = figureRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The viewBox tracks the rendered width so SVG text stays at its true size
  // instead of shrinking to ~3px on a phone. The profile is the centrepiece:
  // it earns a taller well than a sparkline.
  const W = width;
  const H = Math.round(Math.min(400, Math.max(260, W * 0.44)));

  const { quoted, lanes } = useMemo(() => {
    const quotedRows = rows.filter((r) => r.status === "quoted" && r.shortfallPct !== undefined);
    const byEngine = new Map<string, QuoteRow[]>();
    for (const r of quotedRows) {
      const list = byEngine.get(r.engine) ?? [];
      list.push(r);
      byEngine.set(r.engine, list);
    }
    return { quoted: quotedRows, lanes: [...byEngine.entries()] };
  }, [rows]);

  if (quoted.length === 0) return null;

  // Domain spans the configured ladder too, so the axis does not rescale on
  // every streamed row (points would jump sideways).
  const sizes = [...scenario.ladderUsd, ...quoted.map((r) => r.sizeUsd)];
  const xMin = Math.min(...sizes) * 0.72;
  const xMax = Math.max(...sizes) * 1.35;
  const yMin = Math.min(-0.5, ...quoted.map((r) => r.shortfallPct!)) - 0.5;
  const yMax = Math.max(scenario.impactConstraintPct * 1.5, ...quoted.map((r) => r.shortfallPct!)) + 0.8;

  const x = (usd: number) =>
    PAD.l + ((Math.log10(usd) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin))) * (W - PAD.l - PAD.r);
  const y = (pct: number) =>
    H - PAD.b - ((pct - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b);

  const yTicks = niceTicks(yMin, yMax, 5);
  const xTicks = niceLogTicks(xMin, xMax, W - PAD.l - PAD.r);
  const constraintY = y(scenario.impactConstraintPct);
  const zeroY = y(0);
  const shelfX = maxObservedPassingUsd ? x(maxObservedPassingUsd) : PAD.l;

  return (
    <figure ref={figureRef}>
      <div className="flex items-center justify-between pb-1.5">
        <span className="label">depth profile · cost vs sale size</span>
        <span className="num text-[10px] text-ink-faint">log size →</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label="Execution cost vs sale size. The shelf holds below your cost limit; the cliff is where the sale breaks."
      >
        <defs>
          <pattern id="dl-paper" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" fill="none" stroke={C.rule} strokeWidth="1" />
          </pattern>
        </defs>

        {/* plotting well, with graph paper */}
        <rect
          className="chart-well"
          x={PAD.l}
          y={PAD.t}
          width={W - PAD.l - PAD.r}
          height={H - PAD.t - PAD.b}
          fill={C.well}
          stroke={C.rule}
        />
        <rect
          className="chart-grid"
          x={PAD.l}
          y={PAD.t}
          width={W - PAD.l - PAD.r}
          height={H - PAD.t - PAD.b}
          fill="url(#dl-paper)"
          opacity="0.5"
        />

        {/* beyond-constraint region — above the constraint line */}
        <rect
          x={PAD.l}
          y={PAD.t}
          width={W - PAD.l - PAD.r}
          height={Math.max(0, constraintY - PAD.t)}
          fill={C.fail}
          opacity="0.05"
        />
        {/* executable shelf — below the constraint, up to the capacity edge */}
        <rect
          x={PAD.l}
          y={constraintY}
          width={Math.max(0, shelfX - PAD.l)}
          height={Math.max(0, H - PAD.b - constraintY)}
          fill={C.signal}
          opacity="0.07"
        />

        {/* gridlines */}
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={C.rule} strokeWidth="1" />
            <text x={PAD.l - 8} y={y(t) + 3} textAnchor="end" fontSize="10" fill={C.inkFaint} fontFamily="var(--font-mono)">
              {t}%
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={`x${t}`}>
            <line x1={x(t)} x2={x(t)} y1={PAD.t} y2={H - PAD.b} stroke={C.rule} strokeWidth="1" strokeDasharray="1 4" />
            <text x={x(t)} y={H - PAD.b + 15} textAnchor="middle" fontSize="10" fill={C.inkFaint} fontFamily="var(--font-mono)">
              {fmtAxisUsd(t)}
            </text>
          </g>
        ))}

        {/* zero line */}
        <line x1={PAD.l} x2={W - PAD.r} y1={zeroY} y2={zeroY} stroke={C.ruleStrong} strokeWidth="1" />

        {/* constraint line */}
        <line x1={PAD.l} x2={W - PAD.r} y1={constraintY} y2={constraintY} stroke={C.signal} strokeWidth="1" strokeDasharray="6 4" />
        <text x={W - PAD.r - 2} y={constraintY - 6} textAnchor="end" fontSize="10" fill={C.signalBright} fontFamily="var(--font-mono)">
          constraint ≤ {scenario.impactConstraintPct}%
        </text>

        {/* exposure marker */}
        {scenario.exposureUsd >= xMin && scenario.exposureUsd <= xMax ? (
          <g>
            <line
              x1={x(scenario.exposureUsd)}
              x2={x(scenario.exposureUsd)}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke={C.inkMute}
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            <text x={x(scenario.exposureUsd) + 5} y={PAD.t + 11} fontSize="10" fill={C.inkDim} fontFamily="var(--font-mono)">
              exposure {fmtAxisUsd(scenario.exposureUsd)}
            </text>
          </g>
        ) : null}

        {/* observed-capacity shelf edge */}
        {maxObservedPassingUsd ? (
          <g>
            <line x1={shelfX} x2={shelfX} y1={PAD.t} y2={H - PAD.b} stroke={C.signal} strokeWidth="1" opacity="0.5" />
            <text
              x={shelfX - 5}
              y={H - PAD.b - 6}
              textAnchor="end"
              fontSize="10"
              fill={C.signalBright}
              fontFamily="var(--font-mono)"
            >
              capacity {fmtAxisUsd(maxObservedPassingUsd)}
            </text>
          </g>
        ) : null}

        {/* lanes — keyed by point count so each landing restarts the sweep */}
        {lanes.map(([engine, laneRows]) => {
          const color = engine === "onchain-dex" ? C.signal : C.route;
          const sorted = [...laneRows].sort((a, b) => a.sizeUsd - b.sizeUsd);
          const path = sorted.map((r, i) => `${i === 0 ? "M" : "L"}${x(r.sizeUsd)},${y(r.shortfallPct!)}`).join(" ");
          return (
            <g key={engine}>
              <path
                key={`${engine}-${sorted.length}`}
                d={path}
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                opacity="0.9"
                pathLength={1}
                strokeDasharray={1}
                className="lane-draw motion-reduce:animate-none"
              />
              {sorted.map((r) => {
                const pass = (r.shortfallPct ?? 0) <= scenario.impactConstraintPct;
                return (
                  <circle
                    key={`${r.engine}-${r.sizeUsd}-${r.quoteAt}`}
                    cx={x(r.sizeUsd)}
                    cy={y(r.shortfallPct!)}
                    r="3.8"
                    fill={pass ? color : C.fail}
                    stroke={C.well}
                    strokeWidth="1.5"
                  >
                    <title>{`${engine === "onchain-dex" ? "onchain DEX" : "aggregated/RFQ"} · ${fmtAxisUsd(r.sizeUsd)} → ${r.shortfallPct!.toFixed(2)}% cost (${pass ? "within" : "beyond"} constraint)`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-mute">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 bg-signal" /> onchain DEX lane
        </span>
        {lanes.some(([e]) => e === "aggregated-rfq") ? (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 bg-route" /> aggregated lane (may include RFQ)
          </span>
        ) : null}
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 bg-fail" /> breaches your limit
        </span>
        <span className="text-ink-faint">shaded = passing range observed</span>
      </figcaption>
    </figure>
  );
}

function fmtAxisUsd(n: number): string {
  if (n >= 1_000_000) return `$${Math.round((n / 1e6) * 10) / 10}M`;
  if (n >= 1000) return `$${Math.round(n / 1000)}k`;
  return `$${n}`;
}

function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  const step = niceStep(span / count);
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

function niceStep(raw: number): number {
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-6)));
  const n = raw / mag;
  const nice = n >= 5 ? 5 : n >= 2 ? 2 : 1;
  return nice * mag;
}

function niceLogTicks(min: number, max: number, availablePx: number): number[] {
  const lo = Math.ceil(Math.log10(min));
  const hi = Math.floor(Math.log10(max));
  const out: number[] = [];
  for (let e = lo; e <= hi; e++) out.push(10 ** e);
  const maxTicks = Math.max(3, Math.floor(availablePx / 64));
  if (out.length <= maxTicks) return out;
  const stride = Math.ceil(out.length / maxTicks);
  return out.filter((_, i) => i % stride === 0);
}
