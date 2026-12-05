"use client";

/**
 * Signature visual: executable capacity across liquidation sizes.
 * X = sale size (log), Y = total execution cost (shortfall %).
 * Amber lane = onchain DEX routing; blue lane = aggregated (may include RFQ).
 * Constraint line + pass/fail zones make the cliff readable at a glance.
 */
import { useMemo } from "react";
import type { QuoteRow, Scenario } from "@/lib/types";

const W = 760;
const H = 320;
const PAD = { l: 52, r: 24, t: 18, b: 34 };

export function CapacityChart({
  rows,
  scenario,
  maxObservedPassingUsd,
}: {
  rows: QuoteRow[];
  scenario: Scenario;
  maxObservedPassingUsd: number | null;
}) {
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

  const xMin = Math.min(...quoted.map((r) => r.sizeUsd)) * 0.7;
  const xMax = Math.max(...quoted.map((r) => r.sizeUsd)) * 1.3;
  const yMin = Math.min(-1, ...quoted.map((r) => r.shortfallPct!)) - 0.4;
  const yMax = Math.max(scenario.impactConstraintPct * 1.6, ...quoted.map((r) => r.shortfallPct!)) + 0.6;

  const x = (usd: number) =>
    PAD.l + ((Math.log10(usd) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin))) * (W - PAD.l - PAD.r);
  const y = (pct: number) =>
    H - PAD.b - ((pct - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b);

  const yTicks = niceTicks(yMin, yMax, 5);
  const xTicks = niceLogTicks(xMin, xMax);

  const constraintY = y(scenario.impactConstraintPct);
  const zeroY = y(0);

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Execution cost vs sale size">
        {/* pass/fail zones relative to the constraint */}
        <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={Math.max(0, constraintY - PAD.t)} fill="#3ecf9a" opacity="0.05" />
        <rect x={PAD.l} y={constraintY} width={W - PAD.l - PAD.r} height={Math.max(0, H - PAD.b - constraintY)} fill="#ef5f74" opacity="0.05" />

        {/* gridlines */}
        {yTicks.map((t) => (
          <g key={`y${t}`}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#232b34" strokeWidth="1" />
            <text x={PAD.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#6f7b88" fontFamily="var(--font-mono)">
              {t}%
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={`x${t}`} x={x(t)} y={H - PAD.b + 16} textAnchor="middle" fontSize="10" fill="#6f7b88" fontFamily="var(--font-mono)">
            {fmtAxisUsd(t)}
          </text>
        ))}

        {/* zero line */}
        <line x1={PAD.l} x2={W - PAD.r} y1={zeroY} y2={zeroY} stroke="#303a45" strokeWidth="1" />

        {/* constraint line */}
        <line x1={PAD.l} x2={W - PAD.r} y1={constraintY} y2={constraintY} stroke="#e2a33b" strokeWidth="1" strokeDasharray="5 4" />
        <text x={W - PAD.r} y={constraintY - 5} textAnchor="end" fontSize="10" fill="#e2a33b" fontFamily="var(--font-mono)">
          constraint {scenario.impactConstraintPct}%
        </text>

        {/* exposure marker */}
        {scenario.exposureUsd >= xMin && scenario.exposureUsd <= xMax ? (
          <g>
            <line
              x1={x(scenario.exposureUsd)}
              x2={x(scenario.exposureUsd)}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke="#8a93a3"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            <text
              x={x(scenario.exposureUsd) + 4}
              y={PAD.t + 10}
              fontSize="10"
              fill="#8a93a3"
              fontFamily="var(--font-mono)"
            >
              exposure {fmtAxisUsd(scenario.exposureUsd)}
            </text>
          </g>
        ) : null}

        {/* observed capacity shading */}
        {maxObservedPassingUsd ? (
          <rect
            x={PAD.l}
            y={PAD.t}
            width={Math.max(0, x(maxObservedPassingUsd) - PAD.l)}
            height={H - PAD.t - PAD.b}
            fill="#e2a33b"
            opacity="0.06"
          />
        ) : null}

        {/* lanes */}
        {lanes.map(([engine, laneRows]) => {
          const color = engine === "onchain-dex" ? "#e2a33b" : "#6fa8ff";
          const sorted = [...laneRows].sort((a, b) => a.sizeUsd - b.sizeUsd);
          const path = sorted.map((r, i) => `${i === 0 ? "M" : "L"}${x(r.sizeUsd)},${y(r.shortfallPct!)}`).join(" ");
          return (
            <g key={engine}>
              <path d={path} fill="none" stroke={color} strokeWidth="1.5" opacity="0.85" />
              {sorted.map((r) => {
                const pass = (r.shortfallPct ?? 0) <= scenario.impactConstraintPct;
                return (
                  <g key={`${r.engine}-${r.sizeUsd}`}>
                    <circle
                      cx={x(r.sizeUsd)}
                      cy={y(r.shortfallPct!)}
                      r="4"
                      fill={pass ? color : "#ef5f74"}
                      stroke="#0a0d10"
                      strokeWidth="1.5"
                    >
                      <title>{`${r.engine} · ${fmtAxisUsd(r.sizeUsd)} → ${r.shortfallPct!.toFixed(2)}% (${pass ? "within constraint" : "beyond"})`}</title>
                    </circle>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-4 text-[10.5px] text-paper-mute">
        <span>
          <span className="text-amber">◆</span> onchain DEX lane
        </span>
        {lanes.some(([e]) => e === "aggregated-rfq") ? (
          <span>
            <span className="text-route">◆</span> aggregated lane (may include RFQ)
          </span>
        ) : null}
        <span>red points violate the constraint</span>
        <span>shaded region = observed passing range</span>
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

function niceLogTicks(min: number, max: number): number[] {
  const lo = Math.ceil(Math.log10(min));
  const hi = Math.floor(Math.log10(max));
  const out: number[] = [];
  for (let e = lo; e <= hi; e++) out.push(10 ** e);
  return out.length > 7 ? out.filter((_, i) => i % 2 === 0) : out;
}
