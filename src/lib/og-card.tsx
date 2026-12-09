import { ImageResponse } from "next/og";
import { EXAMPLE_CAPACITY, EXAMPLE_ROWS, EXAMPLE_SCENARIO } from "@/lib/example-reading";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_ALT = "Depthline: prove a token can be sold before you lend against it";
export const OG_CONTENT_TYPE = "image/png";

// Day chart palette (globals.css :root)
const C = {
  paper: "#f3f5f6",
  sheet: "#ffffff",
  ink: "#0d1b2a",
  ink2: "#354455",
  ink3: "#536173",
  line: "#dfe5e9",
  sea: "#0f4c75",
  shoal1: "#eaf3f7",
  shoal2: "#d4e6ef",
  shoal3: "#b2d1e2",
  hazard: "#ad1659",
  hazardWash: "#f9e6ef",
  sediment: "#ebe8e1",
  sedimentLine: "#dcd6ca",
};

/**
 * The social card is the landing page on one plate: the mark, the question,
 * and the example reading drawn as the product draws it — shelf, limit,
 * cliff. Rendered by next/og (satori: flex layout, inline SVG).
 */
export function renderOgCard() {
  // the example reading, in plate coordinates
  const W = 440;
  const H = 330;
  const x0 = 16;
  const x1 = W - 16;
  const y0 = 34;
  const y1 = H - 16;
  const lo = Math.log10(700);
  const hi = Math.log10(330_000);
  const yMax = 11;
  const x = (s: number) => x0 + ((Math.log10(s) - lo) / (hi - lo)) * (x1 - x0);
  const y = (c: number) => y0 + (Math.min(c, yMax) / yMax) * (y1 - y0);
  const limit = EXAMPLE_SCENARIO.impactConstraintPct;
  const pts = EXAMPLE_ROWS.map((r) => [x(r.sizeUsd), y(r.shortfallPct as number), r.shortfallPct as number] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const ground = `${line} L${pts[pts.length - 1][0].toFixed(1)},${y1} L${pts[0][0].toFixed(1)},${y1} Z`;
  const capX = x(EXAMPLE_CAPACITY);
  const expX = x(EXAMPLE_SCENARIO.exposureUsd);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: C.paper,
          color: C.ink,
          padding: "56px 64px 52px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="44" height="44" viewBox="0 0 24 24">
              <rect width="24" height="24" rx="6" fill={C.sea} />
              <path
                d="M4 8.75h7.4c1.3 0 2.1.7 2.6 1.9l3.2 8.6"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="11.4" cy="8.75" r="2.1" fill="#ffffff" />
            </svg>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>Depthline</div>
          </div>
          <div style={{ display: "flex", fontSize: 22, color: C.ink3 }}>Collateral preflight for Solana lending</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 24, width: 600 }}>
            <div style={{ display: "flex", fontSize: 62, fontWeight: 700, lineHeight: 1.04, letterSpacing: -1.5 }}>
              Prove it can be sold before you lend against it.
            </div>
            <div style={{ display: "flex", fontSize: 25, color: C.ink2, lineHeight: 1.4 }}>
              Live quotes at every size up to your exposure: where the market stops paying, and what stays uncovered.
            </div>
          </div>

          <div
            style={{
              display: "flex",
              position: "relative",
              background: C.sheet,
              border: `1px solid ${C.line}`,
              borderRadius: 18,
              padding: 10,
            }}
          >
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
              {/* water column: shallow to deep, then past the limit */}
              <rect x={x0} y={y0} width={x1 - x0} height={y(limit) - y0} fill={C.shoal1} />
              <rect x={x0} y={y(2.5)} width={x1 - x0} height={y(limit) - y(2.5)} fill={C.shoal2} />
              <rect x={x0} y={y(4)} width={x1 - x0} height={y(limit) - y(4)} fill={C.shoal3} />
              <rect x={x0} y={y(limit)} width={x1 - x0} height={y1 - y(limit)} fill={C.hazardWash} />
              {/* ground under the depth line */}
              <path d={ground} fill={C.sediment} stroke={C.sedimentLine} strokeWidth="1" />
              {/* surface, limit, exposure, capacity */}
              <line x1={x0} x2={x1} y1={y0} y2={y0} stroke={C.ink3} strokeWidth="1.5" />
              <line x1={x0} x2={x1} y1={y(limit)} y2={y(limit)} stroke={C.hazard} strokeWidth="2.5" strokeDasharray="10 7" />
              <line x1={expX} x2={expX} y1={y0} y2={y1} stroke={C.ink2} strokeWidth="1.5" strokeDasharray="3 5" />
              <line x1={capX} x2={capX} y1={y0} y2={y1} stroke={C.sea} strokeWidth="2.5" />
              {/* the depth line and its soundings */}
              <path d={line} fill="none" stroke={C.ink} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
              {pts.map(([px, py, c]) => (
                <circle key={px} cx={px} cy={py} r="6" fill={c <= limit ? C.ink : C.hazard} stroke={C.sheet} strokeWidth="2.5" />
              ))}
              {/* neat line */}
              <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke={C.ink2} strokeWidth="1.5" />
            </svg>
            {/* labels as positioned text: satori draws SVG text unreliably */}
            <div
              style={{
                position: "absolute",
                display: "flex",
                top: 14,
                right: W + 10 - capX + 8,
                fontSize: 17,
                fontWeight: 700,
                color: C.sea,
              }}
            >
              Capacity $140k
            </div>
            <div
              style={{
                position: "absolute",
                display: "flex",
                top: 10 + y(limit) - 27,
                left: 10 + x0 + 10,
                fontSize: 17,
                fontWeight: 600,
                color: C.hazard,
              }}
            >
              5% limit
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 21, color: C.ink3 }}>
          <div style={{ display: "flex" }}>Observed, never extrapolated. Every number names its source.</div>
          <div style={{ display: "flex" }}>Read-only. No wallet, no sign-in.</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
