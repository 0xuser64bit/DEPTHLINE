"use client";

/**
 * DepthProfile — Depthline's signature reading, drawn as a hydrographic
 * cross-section.
 *
 *   x  sale size (log)
 *   y  execution cost, increasing DOWNWARD — cost is depth
 *
 * The reading line is the seabed. Where it sits near the surface the sale
 * clears cheaply (the shelf); where it breaks and drops below the limit
 * isobath, liquidation stops paying (the cliff). Water above the seabed is
 * tinted by depth band; sediment fills beneath it. Ranges no sounding has
 * reached are hatched as unsounded — nothing between or beyond soundings is
 * ever presented as measured.
 *
 * The plate's graduated border is the chart's neat line, and its segments
 * are the real axis graduations (1-2-5 steps in size, round steps in cost).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Engine, QuoteRow } from "@/lib/types";
import { cn } from "@/lib/cn";
import { formatCents, formatPct, formatUsd } from "@/lib/calc/amount";
import { plural } from "@/lib/plural";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface DepthScenario {
  ladderUsd: number[];
  exposureUsd: number;
  impactConstraintPct: number;
  engines: Engine[];
}

export type DepthState = "idle" | "running" | "done";

const G = 4; // graduated border thickness

export function DepthProfile({
  rows,
  scenario,
  capacityUsd,
  state,
  annotate = false,
  drawIn = false,
  className,
  title = "Depth profile",
  compact = false,
}: {
  rows: QuoteRow[];
  scenario: DepthScenario;
  /** largest passing size observed; null when none (or not yet known) */
  capacityUsd: number | null;
  state: DepthState;
  /** explanatory labels for the landing and method pages */
  annotate?: boolean;
  /** draw the seabed in on mount (the landing's one orchestrated moment) */
  drawIn?: boolean;
  className?: string;
  title?: string;
  compact?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useIsoLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const narrow = width < 560;
  const W = width;
  // Mirrored by the wrapper's CSS height: change both together.
  const H = Math.round(Math.min(compact ? 360 : 470, Math.max(narrow ? 300 : 340, W * (compact ? 0.4 : 0.46))));
  const PAD = { l: narrow ? 38 : 46, r: narrow ? 10 : 16, t: 46, b: 30 };
  const x0 = PAD.l + G;
  const x1 = W - PAD.r - G;
  const y0 = PAD.t + G;
  const y1 = H - PAD.b - G;

  const c = scenario.impactConstraintPct;
  const primary: Engine = scenario.engines.includes("onchain-dex") ? "onchain-dex" : scenario.engines[0] ?? "onchain-dex";

  const model = useMemo(() => {
    const quoted = rows.filter((r) => r.status === "quoted" && r.shortfallPct !== undefined && Number.isFinite(r.shortfallPct));
    const lanes = new Map<Engine, QuoteRow[]>();
    for (const r of quoted) lanes.set(r.engine, [...(lanes.get(r.engine) ?? []), r]);
    for (const [k, v] of lanes) lanes.set(k, [...v].sort((a, b) => a.sizeUsd - b.sizeUsd));
    const failed = rows.filter((r) => r.status !== "quoted");
    const plannedSizes = [...new Set([...scenario.ladderUsd, ...rows.map((r) => r.sizeUsd)])].sort((a, b) => a - b);
    return { quoted, lanes, failed, plannedSizes };
  }, [rows, scenario.ladderUsd]);

  // ---- scales ---------------------------------------------------------------
  const sizes = [...model.plannedSizes, scenario.exposureUsd].filter((s) => s > 0);
  const sMin = Math.min(...sizes);
  const sMax = Math.max(...sizes);
  const xMin = sMin * 0.72;
  const xMax = sMax === sMin ? sMax * 2 : sMax * 1.38;
  const lx = (v: number) => Math.log10(v);
  const x = (usd: number) => x0 + ((lx(usd) - lx(xMin)) / (lx(xMax) - lx(xMin))) * (x1 - x0);

  const costs = model.quoted.map((r) => r.shortfallPct as number);
  const deepest = costs.length ? Math.max(...costs) : 0;
  const shallowest = costs.length ? Math.min(...costs) : 0;
  // Keep the shelf legible: soundings far below the limit are clipped at a
  // floor and labelled with their true depth rather than squashing the chart.
  const floor = Math.max(c * 3, 4);
  const yMaxRaw = Math.max(c * 1.7, deepest * 1.08);
  const yMax = Math.min(yMaxRaw, floor);
  const yMin = Math.min(0, shallowest) - (yMax - Math.min(0, shallowest)) * 0.06;
  const y = (pct: number) => y0 + ((Math.min(pct, yMax) - yMin) / (yMax - yMin)) * (y1 - y0);

  const surfaceY = y(0);
  const limitY = y(c);
  const xTicks = logTicks(xMin, xMax);
  const xLabels = thinTicks(
    xTicks.filter((t) => t.major),
    x,
    narrow ? 52 : 64,
  );
  const yTicks = linTicks(Math.max(0, yMin), yMax, narrow ? 4 : 6);

  // ---- seabed geometry (primary lane) ---------------------------------------
  const seabed = model.lanes.get(primary) ?? [];
  const seabedPts = seabed.map((r) => [x(r.sizeUsd), y(r.shortfallPct as number)] as const);
  const seabedPath = seabedPts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const groundPath =
    seabedPts.length >= 2
      ? `${seabedPath} L${seabedPts[seabedPts.length - 1][0].toFixed(1)},${y1} L${seabedPts[0][0].toFixed(1)},${y1} Z`
      : "";
  const firstX = seabedPts.length ? seabedPts[0][0] : null;
  const lastX = seabedPts.length ? seabedPts[seabedPts.length - 1][0] : null;

  const capX = capacityUsd ? x(capacityUsd) : null;
  const expX = x(scenario.exposureUsd);
  const firstBreach = seabed.find((r) => (r.shortfallPct as number) > c) ?? null;

  // Unsounded spans: everything outside the sounded range (all of it, idle).
  const unsounded: [number, number][] =
    firstX === null || lastX === null
      ? [[x0, x1]]
      : ([
          [x0, firstX],
          [lastX, x1],
        ].filter(([a, b]) => b - a > 1) as [number, number][]);

  // ---- band tints (depth zones of the water column) -------------------------
  const bands: { from: number; to: number; cls: string }[] = [
    { from: yMin, to: 0, cls: "fill-shoal-1" },
    { from: 0, to: c / 3, cls: "fill-shoal-1" },
    { from: c / 3, to: (2 * c) / 3, cls: "fill-shoal-2" },
    { from: (2 * c) / 3, to: c, cls: "fill-shoal-3" },
    { from: c, to: yMax, cls: "fill-hazard-wash" },
  ];

  // ---- interaction: one tab stop, arrow keys walk the soundings --------------
  const interactive = model.quoted.length > 0 && !annotate;
  const ordered = useMemo(
    () => [...model.quoted].sort((a, b) => a.sizeUsd - b.sizeUsd || (a.engine === primary ? -1 : 1)),
    [model.quoted, primary],
  );
  const [focusIdx, setFocusIdx] = useState<number | null>(null);
  const focused = focusIdx !== null ? ordered[Math.min(focusIdx, ordered.length - 1)] ?? null : null;

  const onPointer = useCallback(
    (e: React.PointerEvent<SVGRectElement>) => {
      if (!ordered.length) return;
      const svg = e.currentTarget.ownerSVGElement;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * W;
      let best = 0;
      let bestD = Infinity;
      ordered.forEach((r, i) => {
        const d = Math.abs(x(r.sizeUsd) - px);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      setFocusIdx(best);
    },
    // x depends on W and the domain, both captured via ordered/W
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ordered, W, xMin, xMax],
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (!ordered.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setFocusIdx((i) => (i === null ? 0 : Math.min(ordered.length - 1, i + 1)));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setFocusIdx((i) => (i === null ? 0 : Math.max(0, i - 1)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusIdx(ordered.length - 1);
    } else if (e.key === "Escape") {
      setFocusIdx(null);
    }
  };

  // ---- sounding labels (italic depth numerals), collision-thinned ----------
  // A label sits up and to the right of its sounding — open water on a
  // descending profile. Near the right edge it moves to the left, level with
  // the mark, where the ground is. The soundings that carry the reading (the
  // last that cleared the limit, the first that broke it) are placed first;
  // the rest fill in wherever they don't collide.
  const labels = useMemo(() => {
    type Box = { l: number; r: number; t: number; b: number };
    const out = new Map<string, { x: number; y: number; anchor: "start" | "end" }>();
    const boxes: Box[] = [];
    const hits = (a: Box) => boxes.some((o) => a.l < o.r + 3 && a.r > o.l - 3 && a.t < o.b + 1 && a.b > o.t - 1);
    if (annotate && firstBreach) {
      const fx = x(firstBreach.sizeUsd);
      const fy = Math.min(y1 - 12, y(firstBreach.shortfallPct as number) + 12);
      const flip = fx + 70 > x1;
      boxes.push(flip ? { l: fx - 72, r: fx - 8, t: fy - 12, b: fy + 3 } : { l: fx + 8, r: fx + 72, t: fy - 12, b: fy + 3 });
    }
    const lastPass = [...seabed].reverse().find((r) => (r.shortfallPct as number) <= c) ?? null;
    const priority = [lastPass, firstBreach].filter(Boolean) as QuoteRow[];
    const rest = seabed.filter((r) => !priority.includes(r));

    // The limit is named at the left edge, where the profile is usually
    // shallowest. A thin book can start right at the limit, so the name
    // takes the first free place among left-above, right-above, left-below,
    // after the two soundings that carry the reading and clear of every mark.
    const marks: Box[] = seabed.map((r) => {
      const px = x(r.sizeUsd);
      const py = Math.min(y(r.shortfallPct as number), y1);
      return { l: px - 5, r: px + 5, t: py - 5, b: py + 5 };
    });
    const limitW = `${c}% limit`.length * 6.6;
    const limitAt = (place: "left" | "right" | "below") => {
      const l = place === "right" ? x1 - 8 - limitW : x0 + 8;
      return place === "below"
        ? { box: { l, r: l + limitW, t: limitY + 4, b: limitY + 18 }, x: l, y: limitY + 16, anchor: "start" as const }
        : { box: { l, r: l + limitW, t: limitY - 19, b: limitY - 4 }, x: place === "right" ? x1 - 8 : l, y: limitY - 7, anchor: (place === "right" ? "end" : "start") as "start" | "end" };
    };
    const place = (r: QuoteRow) => {
      const px = x(r.sizeUsd);
      const py = Math.min(y(r.shortfallPct as number), y1);
      const text = fmtDepth(r.shortfallPct as number);
      const w = text.length * 6.4 + ((r.shortfallPct as number) > yMax ? 10 : 0);
      const flip = px + 6 + w > x1 - 2;
      // too close to the top edge for a label above: hang it below instead
      const below = !flip && py - 19 < y0 + 2;
      // a flipped label level with a mark on the floor would cross the border: lift it
      const lift = flip && py + 9 > y1;
      const box: Box = flip
        ? lift
          ? { l: px - 9 - w, r: px - 9, t: py - 19, b: py - 6 }
          : { l: px - 9 - w, r: px - 9, t: py - 5, b: py + 7 }
        : below
          ? { l: px + 6, r: px + 6 + w, t: py + 5, b: py + 18 }
          : { l: px + 6, r: px + 6 + w, t: py - 19, b: py - 6 };
      if (hits(box)) return;
      boxes.push(box);
      out.set(
        key(r),
        flip
          ? { x: px - 9, y: lift ? py - 8 : py + 4, anchor: "end" }
          : { x: px + 6, y: below ? py + 16 : py - 8, anchor: "start" },
      );
    };
    priority.forEach(place);
    // "below" would sit on the landing's "Past your limit" annotation
    const candidates = (annotate ? ["left", "right"] : ["left", "right", "below"]) as ("left" | "right" | "below")[];
    const limit =
      candidates.map(limitAt).find((o) => !hits(o.box) && !marks.some((m) => o.box.l < m.r && o.box.r > m.l && o.box.t < m.b && o.box.b > m.t)) ??
      limitAt("left");
    boxes.push(limit.box);
    rest.forEach(place);
    return { points: out, limit };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seabed, W, H, xMin, xMax, yMin, yMax, annotate, firstBreach, c]);

  // Top marker labels: exposure and capacity share two rows when close.
  const topLabels: { x: number; text: string; tone: "ink" | "sea"; row: 0 | 1; anchor: "start" | "end" | "middle" }[] = [];
  topLabels.push({ x: expX, text: `Your exposure ${axisUsd(scenario.exposureUsd)}`, tone: "ink", row: 0, anchor: "middle" });
  if (capX !== null && capacityUsd) {
    const close = Math.abs(capX - expX) < (narrow ? 150 : 190);
    topLabels.push({ x: capX, text: `Capacity ${axisUsd(capacityUsd)}`, tone: "sea", row: close ? 1 : 0, anchor: "middle" });
  }

  const ariaSummary = summarize({ state, seabed, capacityUsd, scenario, failed: model.failed.length });

  return (
    <figure className={cn("@container w-full", className)}>
      {/* The plot's height follows its width (H below). It is reserved in
          CSS from the container's width, so the server render, drawn before
          the width is measured, already takes the box it will have and
          nothing beneath it moves when the page hydrates. */}
      <div
        ref={wrapRef}
        className={cn(
          "relative w-full rounded-xs focus-visible:outline-offset-4",
          compact
            ? "h-[clamp(300px,40cqw,360px)] @min-[560px]:h-[clamp(340px,40cqw,360px)]"
            : "h-[clamp(300px,46cqw,470px)] @min-[560px]:h-[clamp(340px,46cqw,470px)]",
          interactive && "cursor-crosshair",
        )}
        tabIndex={interactive ? 0 : undefined}
        role={interactive ? "group" : undefined}
        aria-label={interactive ? `${title}. ${ariaSummary} Use the arrow keys to read each sounding.` : undefined}
        onKeyDown={interactive ? onKey : undefined}
        onBlur={() => setFocusIdx(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block size-full select-none"
          role="img"
          aria-label={`${title}. ${ariaSummary}`}
        >
          <defs>
            <clipPath id={`${uid}-plot`}>
              <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} />
            </clipPath>
            <pattern id={`${uid}-sed`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <rect width="7" height="7" className="fill-sediment" />
              <line x1="0" y1="0" x2="0" y2="7" className="stroke-sediment-line" strokeWidth="1" />
            </pattern>
            <pattern id={`${uid}-uns`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" className="stroke-ink-4" strokeWidth="0.9" strokeOpacity="0.32" />
            </pattern>
            <pattern id={`${uid}-haz`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <line x1="0" y1="0" x2="0" y2="6" className="stroke-hazard" strokeWidth="1" strokeOpacity="0.28" />
            </pattern>
          </defs>

          {/* ---- water column: depth bands ---------------------------------- */}
          <g clipPath={`url(#${uid}-plot)`}>
            {bands.map((b, i) =>
              b.to > b.from ? (
                <rect key={i} x={x0} width={x1 - x0} y={y(b.from)} height={Math.max(0, y(b.to) - y(b.from))} className={b.cls} />
              ) : null,
            )}
            {/* over the limit: deep water carries the hazard hatch */}
            <rect x={x0} width={x1 - x0} y={limitY} height={Math.max(0, y1 - limitY)} fill={`url(#${uid}-haz)`} />

            {/* faint isobath gridlines at the cost ticks */}
            {yTicks.map((t) =>
              t === 0 || Math.abs(t - c) < 1e-9 ? null : (
                <line key={t} x1={x0} x2={x1} y1={y(t)} y2={y(t)} className="stroke-ink" strokeOpacity="0.07" strokeWidth="1" />
              ),
            )}

            {/* ground beneath the depth line */}
            {groundPath ? (
              <path d={groundPath} fill={`url(#${uid}-sed)`} className={cn(drawIn && "rise")} style={drawIn ? { animationDelay: "900ms" } : undefined} />
            ) : null}

            {/* unsounded ranges: depth unknown, so the water column is withheld */}
            {unsounded.map(([a, b]) => (
              <g key={`${a}-${b}`}>
                <rect x={a} width={b - a} y={y0} height={y1 - y0} className="fill-sheet-2" />
                <rect x={a} width={b - a} y={y0} height={y1 - y0} fill={`url(#${uid}-uns)`} />
              </g>
            ))}

            {/* surface: the reference price */}
            <line x1={x0} x2={x1} y1={surfaceY} y2={surfaceY} className="stroke-ink-3" strokeWidth="1" />

            {/* the limit isobath */}
            <line x1={x0} x2={x1} y1={limitY} y2={limitY} className="stroke-hazard" strokeWidth="1.5" strokeDasharray="7 5" />

            {/* exposure and capacity markers */}
            <line x1={expX} x2={expX} y1={y0} y2={y1} className="stroke-ink-2" strokeWidth="1" strokeDasharray="2 4" />
            {capX !== null ? <line x1={capX} x2={capX} y1={y0} y2={y1} className="stroke-sea" strokeWidth="1.5" /> : null}

            {/* secondary lane (aggregated / RFQ): a line, no ground */}
            {[...model.lanes.entries()]
              .filter(([e]) => e !== primary)
              .map(([e, lane]) => (
                <path
                  key={e}
                  d={lane.map((r, i) => `${i ? "L" : "M"}${x(r.sizeUsd).toFixed(1)},${y(r.shortfallPct as number).toFixed(1)}`).join(" ")}
                  fill="none"
                  className="stroke-rfq"
                  strokeWidth="1.75"
                  strokeDasharray="5 3"
                />
              ))}

            {/* the depth line */}
            {seabedPts.length >= 2 ? (
              <path
                d={seabedPath}
                fill="none"
                className={cn("stroke-ink", drawIn && "line-draw")}
                strokeWidth="2.25"
                strokeLinejoin="round"
                strokeLinecap="round"
                pathLength={drawIn ? 1 : undefined}
              />
            ) : null}

            {/* focus hairline */}
            {focused ? (
              <line x1={x(focused.sizeUsd)} x2={x(focused.sizeUsd)} y1={y0} y2={y1} className="stroke-sea" strokeWidth="1" strokeOpacity="0.6" />
            ) : null}
          </g>

          {/* ---- graduated neat line --------------------------------------- */}
          <NeatLine
            x0={x0}
            x1={x1}
            y0={y0}
            y1={y1}
            xStops={xTicks.map((t) => x(t.v)).filter((v) => v > x0 && v < x1)}
            yStops={yTicks.map((t) => y(t)).filter((v) => v > y0 && v < y1)}
          />

          {/* ---- axes --------------------------------------------------------- */}
          {xLabels.map((t) => (
            <text key={t} x={x(t)} y={y1 + G + 17} textAnchor="middle" className="fill-ink-3 text-[11px] tnum">
              {axisUsd(t)}
            </text>
          ))}
          {yTicks.map((t) => (
            <text key={t} x={x0 - G - 7} y={y(t) + 3.5} textAnchor="end" className="fill-ink-3 text-[11px] tnum">
              {fmtTick(t)}%
            </text>
          ))}

          {/* ---- planned soundings: lead marks hanging from the top edge ---- */}
          {state !== "done"
            ? model.plannedSizes.map((s) => {
                const landed = rows.some((r) => r.sizeUsd === s);
                return (
                  <path
                    key={s}
                    d={`M${x(s) - 3.5},${y0 - G - 7} L${x(s) + 3.5},${y0 - G - 7} L${x(s)},${y0 - G - 1} Z`}
                    className={landed ? "fill-ink-2" : "fill-ink-4"}
                    fillOpacity={landed ? 1 : 0.5}
                  />
                );
              })
            : null}

          {/* ---- marker labels above the plate ------------------------------- */}
          {topLabels.map((l) => {
            const yy = l.row === 0 ? 16 : 31;
            const anchor = l.x < x0 + 70 ? "start" : l.x > x1 - 70 ? "end" : l.anchor;
            return (
              <text
                key={l.text}
                x={anchor === "start" ? Math.max(l.x - 4, 2) : anchor === "end" ? Math.min(l.x + 4, W - 2) : l.x}
                y={yy}
                textAnchor={anchor}
                className={cn("text-[11.5px] font-semibold tnum", l.tone === "sea" ? "fill-sea-ink" : "fill-ink-2")}
              >
                {l.text}
              </text>
            );
          })}

          {/* ---- hydrographic annotations (italic) -------------------------- */}
          <g className="hydro">
            {/* placed clear of the soundings (see labels) */}
            <text x={labels.limit.x} y={labels.limit.y} textAnchor={labels.limit.anchor} className="halo fill-hazard text-[12px] font-medium">
              {c}% limit
            </text>
            {state === "idle" && !rows.length ? (
              <text x={(x0 + x1) / 2} y={(limitY + y1) / 2 + 4} textAnchor="middle" className="halo fill-ink-3 text-[14px]">
                {narrow ? (
                  // a phone's plot is ~230px wide: the sentence would run off it
                  <>
                    <tspan x={(x0 + x1) / 2} dy="-0.6em">
                      Unsounded
                    </tspan>
                    <tspan x={(x0 + x1) / 2} dy="1.3em">
                      {plural(model.plannedSizes.length * scenario.engines.length, "sounding")} planned
                    </tspan>
                  </>
                ) : (
                  <>Unsounded — run the preflight to take {plural(model.plannedSizes.length * scenario.engines.length, "sounding")}</>
                )}
              </text>
            ) : null}
            {lastX !== null && x1 - lastX > 84 ? (
              <text x={(lastX + x1) / 2} y={y0 + 18} textAnchor="middle" className="halo fill-ink-3 text-[12px]">
                unsounded
              </text>
            ) : null}
            {annotate && capX !== null && seabedPts.length ? (
              <>
                <text x={x0 + 10} y={Math.min(limitY - 26, seabedPts[0][1] + 30)} className="halo fill-ink-2 text-[13px]">
                  Executable shelf
                </text>
                {firstBreach ? (
                  <text
                    x={x(firstBreach.sizeUsd) + 70 > x1 ? x(firstBreach.sizeUsd) - 9 : x(firstBreach.sizeUsd) + 9}
                    y={Math.min(y1 - 12, y(firstBreach.shortfallPct as number) + 12)}
                    textAnchor={x(firstBreach.sizeUsd) + 70 > x1 ? "end" : "start"}
                    className="halo fill-hazard text-[13px] font-medium"
                  >
                    The cliff
                  </text>
                ) : null}
                <text x={x0 + 10} y={limitY + 20} className="halo fill-ink-3 text-[12px]">
                  {narrow ? "Past your limit" : "Deeper than your limit — the sale stops paying"}
                </text>
              </>
            ) : null}
          </g>

          {/* ---- soundings ---------------------------------------------------- */}
          {[...model.lanes.entries()].map(([e, lane]) =>
            lane.map((r) => {
              const pass = (r.shortfallPct as number) <= c;
              const cx = x(r.sizeUsd);
              const cy = y(r.shortfallPct as number);
              const clipped = (r.shortfallPct as number) > yMax;
              const isPrimary = e === primary;
              const isFocused = focused && key(focused) === key(r);
              return (
                <g key={key(r)} className={state === "running" ? "sounding-land" : undefined}>
                  {isPrimary ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isFocused ? 6 : 4.25}
                      className={cn(pass ? "fill-ink" : "fill-hazard", "stroke-sheet")}
                      strokeWidth="2"
                    />
                  ) : (
                    <path
                      d={`M${cx},${cy - 5} L${cx + 5},${cy} L${cx},${cy + 5} L${cx - 5},${cy} Z`}
                      className={cn("stroke-sheet", pass ? "fill-rfq" : "fill-hazard")}
                      strokeWidth="1.5"
                    />
                  )}
                  {isPrimary && labels.points.has(key(r)) ? (
                    <text
                      x={labels.points.get(key(r))!.x}
                      y={labels.points.get(key(r))!.y}
                      textAnchor={labels.points.get(key(r))!.anchor}
                      className={cn("halo hydro text-[11.5px] tnum", pass ? "fill-ink-2" : "fill-hazard")}
                    >
                      {clipped ? `↓ ${fmtDepth(r.shortfallPct as number)}` : fmtDepth(r.shortfallPct as number)}
                    </text>
                  ) : null}
                </g>
              );
            }),
          )}

          {/* failed / unroutable rungs: marked at the surface, never plotted */}
          {model.failed.map((r) => {
            const cx = x(r.sizeUsd);
            return (
              <g key={key(r)} className="stroke-hazard" strokeWidth="1.75" strokeLinecap="round">
                <title>{`${axisUsd(r.sizeUsd)} — ${r.status === "no_route" ? "no route" : "quote failed"}`}</title>
                <line x1={cx - 4} x2={cx + 4} y1={surfaceY - 4} y2={surfaceY + 4} />
                <line x1={cx + 4} x2={cx - 4} y1={surfaceY - 4} y2={surfaceY + 4} />
              </g>
            );
          })}

          {/* hit area */}
          {interactive ? (
            <rect
              x={x0}
              y={y0}
              width={x1 - x0}
              height={y1 - y0}
              fill="transparent"
              onPointerMove={onPointer}
              onPointerDown={onPointer}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") setFocusIdx(null);
              }}
            />
          ) : null}
        </svg>

        {focused ? (
          <SoundingCard
            row={focused}
            limit={c}
            left={(x(focused.sizeUsd) / W) * 100}
            top={(Math.min(y(focused.shortfallPct as number), y1) / H) * 100}
            flip={x(focused.sizeUsd) > W * 0.62}
          />
        ) : null}
      </div>
      <span aria-live="polite" className="sr-only">
        {focused ? describe(focused, c) : ""}
      </span>

      <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-3">
        <Key swatch={<span className="size-2.5 rounded-full bg-ink" />}>Sounding within limit</Key>
        <Key swatch={<span className="size-2.5 rounded-full bg-hazard" />}>Over limit</Key>
        {model.lanes.size > 1 || (scenario.engines.includes("aggregated-rfq") && primary !== "aggregated-rfq") ? (
          <Key swatch={<span className="size-2.5 rotate-45 bg-rfq" />}>Aggregated lane (may include RFQ)</Key>
        ) : null}
        <Key swatch={<span className="h-2.5 w-4 rounded-[2px] border border-line-2 bg-[repeating-linear-gradient(45deg,var(--ink-4)_0_1px,transparent_1px_4px)] opacity-70" />}>
          Unsounded
        </Key>
        {model.failed.length ? <Key swatch={<span className="text-sm leading-none font-semibold text-hazard">×</span>}>No quote</Key> : null}
        {!compact ? <span className="text-ink-4">Lines join soundings; costs between them were not measured.</span> : null}
      </figcaption>
    </figure>
  );
}

function Key({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="flex size-4 items-center justify-center">
        {swatch}
      </span>
      {children}
    </span>
  );
}

/** The chart's neat line: alternating graduation segments between rules. */
function NeatLine({
  x0,
  x1,
  y0,
  y1,
  xStops,
  yStops,
}: {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  xStops: number[];
  yStops: number[];
}) {
  const xs = [x0, ...xStops, x1];
  const ys = [y0, ...yStops, y1];
  const seg: React.ReactNode[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    if (i % 2 === 0) continue;
    seg.push(<rect key={`t${i}`} x={xs[i]} y={y0 - G} width={xs[i + 1] - xs[i]} height={G} className="fill-ink-2" />);
    seg.push(<rect key={`b${i}`} x={xs[i]} y={y1} width={xs[i + 1] - xs[i]} height={G} className="fill-ink-2" />);
  }
  for (let i = 0; i < ys.length - 1; i++) {
    if (i % 2 === 0) continue;
    seg.push(<rect key={`l${i}`} x={x0 - G} y={ys[i]} width={G} height={ys[i + 1] - ys[i]} className="fill-ink-2" />);
    seg.push(<rect key={`r${i}`} x={x1} y={ys[i]} width={G} height={ys[i + 1] - ys[i]} className="fill-ink-2" />);
  }
  return (
    <g aria-hidden="true">
      <rect x={x0 - G} y={y0 - G} width={x1 - x0 + 2 * G} height={y1 - y0 + 2 * G} className="fill-sheet" fillOpacity="0" />
      {seg}
      <rect x={x0 - G + 0.5} y={y0 - G + 0.5} width={x1 - x0 + 2 * G - 1} height={y1 - y0 + 2 * G - 1} fill="none" className="stroke-ink-2" strokeWidth="1" />
      <rect x={x0 + 0.5} y={y0 + 0.5} width={x1 - x0 - 1} height={y1 - y0 - 1} fill="none" className="stroke-ink-2" strokeWidth="1" />
    </g>
  );
}

function SoundingCard({ row, limit, left, top, flip }: { row: QuoteRow; limit: number; left: number; top: number; flip: boolean }) {
  const pass = (row.shortfallPct ?? Infinity) <= limit;
  const venues = [...new Set((row.legs ?? []).map((l) => l.label))];
  return (
    <div
      className="pointer-events-none absolute z-10 w-60 rounded-lg border border-line bg-sheet p-3 text-sm shadow-overlay"
      style={{
        left: `${left}%`,
        top: `${top}%`,
        transform: `translate(${flip ? "calc(-100% - 14px)" : "14px"}, -50%)`,
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-ink tnum">{formatUsd(row.sizeUsd, 0)} sale</span>
        <span className="text-xs text-ink-3">{row.engine === "onchain-dex" ? "Onchain DEX" : "Aggregated"}</span>
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-ink-3">Received</dt>
        <dd className="text-right text-ink tnum">{row.outputUsd !== undefined ? formatCents(row.outputUsd) : "—"}</dd>
        <dt className="text-ink-3">Execution cost</dt>
        <dd className={cn("text-right font-semibold tnum", pass ? "text-ink" : "text-hazard")}>{formatPct(row.shortfallPct)}</dd>
        {row.shortfallUsd !== undefined && Number.isFinite(row.shortfallUsd) ? (
          <>
            <dt className="text-ink-3">Cost in USD</dt>
            <dd className="text-right text-ink-2 tnum">{formatCents(row.shortfallUsd)}</dd>
          </>
        ) : null}
        <dt className="text-ink-3">Against limit</dt>
        <dd className={cn("text-right font-medium", pass ? "text-cover" : "text-hazard")}>{pass ? "Within" : "Over"}</dd>
      </dl>
      {venues.length ? <p className="mt-2 truncate border-t border-line pt-2 text-xs text-ink-3">via {venues.join(", ")}</p> : null}
    </div>
  );
}

/* ---- helpers ---------------------------------------------------------------- */

function key(r: QuoteRow) {
  return `${r.engine}:${r.sizeUsd}:${r.quoteAt}`;
}

export function axisUsd(n: number): string {
  if (n >= 1_000_000) return `$${trim(n / 1e6)}M`;
  if (n >= 1000) return `$${trim(n / 1000)}k`;
  return `$${trim(n)}`;
}

function trim(n: number): string {
  return n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}

function fmtDepth(pct: number): string {
  const a = Math.abs(pct);
  const d = a < 10 ? 2 : a < 100 ? 1 : 0;
  return `${pct.toFixed(d)}%`;
}

function fmtTick(t: number): string {
  return Number.isInteger(t) ? String(t) : t.toFixed(1);
}

function describe(r: QuoteRow, limit: number): string {
  const pass = (r.shortfallPct ?? Infinity) <= limit;
  return `${formatUsd(r.sizeUsd, 0)} sale, ${r.engine === "onchain-dex" ? "onchain DEX" : "aggregated"} lane: execution cost ${formatPct(
    r.shortfallPct,
  )}, ${pass ? "within" : "over"} the ${limit}% limit.`;
}

function summarize({
  state,
  seabed,
  capacityUsd,
  scenario,
  failed,
}: {
  state: DepthState;
  seabed: QuoteRow[];
  capacityUsd: number | null;
  scenario: DepthScenario;
  failed: number;
}): string {
  if (!seabed.length) {
    return state === "running"
      ? "Soundings are being taken."
      : `No soundings yet. Limit ${scenario.impactConstraintPct}%, exposure ${formatUsd(scenario.exposureUsd, 0)}.`;
  }
  const first = seabed[0];
  const last = seabed[seabed.length - 1];
  const span =
    seabed.length === 1
      ? `1 sounding, at ${formatUsd(first.sizeUsd, 0)} (${formatPct(first.shortfallPct)} cost).`
      : `${seabed.length} soundings from ${formatUsd(first.sizeUsd, 0)} (${formatPct(first.shortfallPct)} cost) to ${formatUsd(
          last.sizeUsd,
          0,
        )} (${formatPct(last.shortfallPct)}).`;
  return `${span} Limit ${scenario.impactConstraintPct}%. ${
    capacityUsd ? `Largest passing sale ${formatUsd(capacityUsd, 0)}.` : "No sale passed the limit."
  }${failed ? ` ${plural(failed, "size")} returned no quote.` : ""}`;
}

/** 1-2-5 log graduations; decades are "major" (labelled). */
function logTicks(min: number, max: number): { v: number; major: boolean }[] {
  const out: { v: number; major: boolean }[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v >= min && v <= max) out.push({ v, major: m === 1 });
    }
  }
  if (out.filter((t) => t.major).length < 2) {
    for (const t of out) if (t.v / 10 ** Math.floor(Math.log10(t.v)) === 5) t.major = true;
  }
  return out;
}

function thinTicks(ticks: { v: number }[], x: (v: number) => number, minGap: number): number[] {
  const out: number[] = [];
  let last = -Infinity;
  for (const t of ticks) {
    const px = x(t.v);
    if (px - last >= minGap) {
      out.push(t.v);
      last = px;
    }
  }
  return out;
}

function linTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-6)));
  const n = raw / mag;
  const step = (n >= 5 ? 5 : n >= 2 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}
