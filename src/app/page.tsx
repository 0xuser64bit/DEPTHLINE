import type { Metadata } from "next";
import Link from "next/link";
import { MintSearch } from "@/components/mint-search";
import { RecentPreflights } from "@/components/recents";
import { Brand } from "@/components/brand";
import { Frame } from "@/components/ui/frame";
import { PROVENANCE_METHODS } from "@/components/method-notes";
import { CommandPalette } from "@/components/command-palette";
import { SAMPLES } from "@/lib/samples";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Landing() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <Brand />
        <nav className="flex items-center gap-5">
          <a href="#how" className="label transition-colors hover:text-ink">
            how it works
          </a>
          <Link href="/method" className="label transition-colors hover:text-ink">
            method
          </Link>
          <span className="num hidden items-center gap-1 border border-rule-strong px-2 py-1 text-[10px] text-ink-mute sm:inline-flex">
            <kbd className="text-ink-faint">⌘K</kbd> quick preflight
          </span>
        </nav>
      </header>
      <CommandPalette samples={[...SAMPLES]} />

      <main id="main" tabIndex={-1} className="flex-1">
        {/* ---- thesis -------------------------------------------------------- */}
        <section className="flex flex-col gap-10 py-14 lg:grid lg:grid-cols-[1fr_1fr] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-14 lg:py-20">
          <div className="flex flex-col justify-center lg:col-start-1 lg:row-start-1">
            <p className="label mb-5 text-signal">Collateral preflight · Solana lending</p>
            <h1 className="display max-w-xl text-[40px] text-ink sm:text-[52px]">
              Before a token becomes collateral, prove it can be sold.
            </h1>
            <p className="mt-5 max-w-lg text-[14px] leading-relaxed text-ink-dim">
              An oracle tells you what a token is <em className="text-ink not-italic">worth</em>. DEPTHLINE tells you
              what you can actually <em className="text-ink not-italic">exit</em> — live quotes at your exposure size,
              the largest sale inside your cost limit, the cliff beyond it, and everything left uncovered.
            </p>
            <div className="mt-8 max-w-xl">
              <MintSearch />
            </div>
          </div>

          {/* ---- the shape of the product, drawn --------------------------- */}
          <Frame
            ticked
            className="flex flex-col justify-between p-5 lg:col-start-2 lg:row-start-1 lg:row-span-2"
          >
            <div className="flex items-center justify-between">
              <span className="label">the reading</span>
              <span className="num text-[10px] text-ink-faint">cost vs sale size · log</span>
            </div>
            <DepthDrawing />
            <div className="space-y-2.5 border-t border-rule pt-4">
              <LegendRow color="bg-signal" title="Executable shelf" body="sales that clear within your cost limit" />
              <LegendRow color="bg-fail" title="The cliff" body="where the sale stops paying — the remainder stays uncovered" />
              <LegendRow color="bg-route" title="Untested beyond" body="capacity is at least the largest passing size; the rest is unproven" />
            </div>
          </Frame>

          <div className="lg:col-start-1 lg:row-start-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="label mr-1">start with</span>
              {SAMPLES.map((s) => (
                <Link
                  key={s.mint}
                  href={`/analyze/${s.mint}`}
                  className="group flex items-baseline gap-2 border border-rule-strong bg-panel-2 px-2.5 py-1.5 transition-colors duration-150 hover:border-signal/50"
                >
                  <span className="num text-[11.5px] font-medium text-signal">{s.symbol}</span>
                  <span className="text-[11px] text-ink-mute transition-colors group-hover:text-ink-dim">{s.note}</span>
                </Link>
              ))}
            </div>
            <RecentPreflights />
          </div>
        </section>

        {/* ---- what it is / is not --------------------------------------- */}
        <h2 className="sr-only">What DEPTHLINE measures</h2>
        <section className="grid gap-px border border-rule bg-rule sm:grid-cols-3">
          <Thesis
            n="01"
            title="Executable quotes, not pool TVL"
            body="Reserves flatter liquidity. Every rung is a live, executable quote — onchain DEX and aggregated/RFQ lanes kept separate, never blended."
          />
          <Thesis
            n="02"
            title="Sized to your decision"
            body="Set exposure, debt asset, and the execution cost you’ll accept. Get the largest sale that fits — and the exact remainder that doesn’t."
          />
          <Thesis
            n="03"
            title="Evidence you can audit"
            body="Onchain facts, provider data, derived math, and your assumptions — labelled on every number. Missing data shows as missing. Never estimated."
          />
        </section>

        {/* ---- method ----------------------------------------------------- */}
        <section id="how" className="scroll-mt-6 py-14">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
            <div>
              <p className="label text-signal">The preflight</p>
              <h2 className="display mt-3 text-[26px] text-ink">Six stages. One decision.</h2>
              <p className="mt-3 max-w-md text-[13px] leading-relaxed text-ink-dim">
                Each stage adds evidence. Nothing invents it. If something can’t be measured, the report says so — and
                carries the gap forward.
              </p>
              <div className="mt-6 space-y-3 border-t border-rule pt-5">
                {PROVENANCE_METHODS.map((m) => (
                  <div key={m.label} className="grid grid-cols-[88px_1fr] gap-3">
                    <span className="label pt-px">{m.label}</span>
                    <p className="text-[11.5px] leading-relaxed text-ink-mute">{m.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <ol className="border border-rule">
              {STAGES.map((s, i) => (
                <li
                  key={s.title}
                  className={`grid grid-cols-[44px_1fr] ${i > 0 ? "border-t border-rule" : ""}`}
                >
                  <span aria-hidden="true" className="num flex items-start justify-center border-r border-rule py-4 text-[12px] text-signal">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="px-4 py-3.5">
                    <h3 className="text-[13px] font-semibold tracking-tight text-ink">{s.title}</h3>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-mute">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <p className="mt-8 max-w-3xl border-l-2 border-signal-dim pl-4 text-[12px] leading-relaxed text-ink-mute">
            DEPTHLINE measures exit capacity — it is not an oracle, a risk score, or a recommendation. Quotes are
            point-in-time; capacity is bounded by the sizes tested. No composite score: read the evidence.{" "}
            <Link
              href="/method"
              className="text-signal underline decoration-signal/40 underline-offset-2 hover:decoration-signal"
            >
              Read the full method →
            </Link>
          </p>
        </section>
      </main>

      <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule py-5">
        <span className="text-[11px] text-ink-mute">CoinGecko · Jupiter · Solana RPC — attributed on every datum.</span>
        <span className="num text-[10.5px] text-ink-faint">v1 · read-only · no wallet · no transactions</span>
      </footer>
    </div>
  );
}

const STAGES = [
  { title: "Verify the mint onchain", body: "Decimals, supply, mint & freeze authorities — SPL vs Token-2022." },
  { title: "Map the market", body: "Pools, reserves, volume, realized volatility — by venue." },
  { title: "Set your scenario", body: "Exposure, debt asset, and the cost you’ll accept at liquidation." },
  { title: "Quote the ladder", body: "A live executable quote at every size, streamed as it lands." },
  { title: "Bound the capacity", body: "Largest sale that clears, the cliff, and what’s left uncovered." },
  { title: "Assemble the assessment", body: "Deterministic findings — with every gap carried forward, labelled." },
];

function Thesis({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="bg-panel p-5">
      <span aria-hidden="true" className="num text-[11px] font-medium text-signal">
        {n}
      </span>
      <h3 className="mt-3 text-[13.5px] font-semibold tracking-tight text-ink">{title}</h3>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-mute">{body}</p>
    </div>
  );
}

function LegendRow({ color, title, body }: { color: string; title: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span aria-hidden="true" className={`mt-1 size-2 shrink-0 ${color}`} />
      <div>
        <span className="text-[11.5px] font-medium text-ink-dim">{title}</span>
        <span className="text-[11.5px] text-ink-mute"> — {body}</span>
      </div>
    </div>
  );
}

/**
 * The landing's visual thesis — drawn in the same language as the workbench's
 * own depth profile: graph-paper well, amber shelf, the cliff, a constraint
 * line, and the exposure being asked about. This is not an illustration of
 * the product; it is the product's reading, drawn small.
 */
function DepthDrawing() {
  // Screen y maps cost: 0% → 380, 9% → 36 (higher cost, further up).
  // The shelf holds ~1–3% and breaks at the capacity edge; past it the
  // cliff carries the cost through the constraint line.
  const pts: [number, number][] = [
    [36, 334],
    [78, 326],
    [120, 319],
    [162, 307],
    [204, 296],
    [246, 280],
    [274, 265],
    [302, 172],
    [330, 116],
    [358, 51],
  ];
  const d = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px},${py}`).join(" ");
  const edgeX = 274; // capacity edge
  const constraintY = 189; // cost = 5%
  const exposureX = 210;
  return (
    <svg
      viewBox="0 0 420 404"
      className="my-5 w-full"
      role="img"
      aria-label="Execution cost rising slowly across the executable shelf, then breaking past the constraint into the cliff. The exposure being tested sits inside the shelf."
    >
      <defs>
        <linearGradient id="shelf-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f0a63e" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#f0a63e" stopOpacity="0.14" />
        </linearGradient>
        <pattern id="paper" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M28 0H0V28" fill="none" stroke="#1b232b" strokeWidth="1" />
        </pattern>
      </defs>

      {/* plotting well with graph paper */}
      <rect x="36" y="20" width="348" height="356" fill="#040608" stroke="#1b232b" />
      <rect x="36" y="20" width="348" height="356" fill="url(#paper)" opacity="0.5" />

      {/* beyond-constraint region — the air the sale must not enter */}
      <rect x="36" y="20" width="348" height={constraintY - 20} fill="#ec6873" opacity="0.05" />
      {/* executable shelf — up to the capacity edge, below the constraint */}
      <rect x="36" y={constraintY} width={edgeX - 36} height={376 - constraintY} fill="url(#shelf-fill)" />

      {/* constraint */}
      <line x1="36" x2="384" y1={constraintY} y2={constraintY} stroke="#f0a63e" strokeWidth="1" strokeDasharray="6 4" />
      <text x="380" y={constraintY - 7} textAnchor="end" fontSize="10" fill="#ffc76e" fontFamily="var(--font-mono)">
        constraint ≤ 5%
      </text>

      {/* exposure marker — inside the shelf */}
      <line x1={exposureX} x2={exposureX} y1="20" y2="376" stroke="#8b96a3" strokeWidth="1" strokeDasharray="2 4" />
      <text x={exposureX - 6} y="34" textAnchor="end" fontSize="10" fill="#b6bfc8" fontFamily="var(--font-mono)">
        your exposure
      </text>

      {/* capacity edge — where the shelf ends */}
      <line x1={edgeX} x2={edgeX} y1="20" y2="376" stroke="#f0a63e" strokeWidth="1" opacity="0.45" />
      <text x={edgeX + 6} y="372" fontSize="10" fill="#ffc76e" fontFamily="var(--font-mono)">
        capacity
      </text>
      <text x={edgeX + 6} y="360" fontSize="10" fill="#b6bfc8" fontFamily="var(--font-mono)">
        $120k
      </text>

      {/* the reading line */}
      <path d={d} fill="none" stroke="#f0a63e" strokeWidth="1.8" />
      {/* the drop: edge → cliff, drawn in the fail lane */}
      <path d="M274,265 L302,172 L330,116 L358,51" fill="none" stroke="#ec6873" strokeWidth="1.8" />
      {pts.map(([px, py], i) => (
        <circle key={i} cx={px} cy={py} r="3" fill={i >= 7 ? "#ec6873" : "#f0a63e"} stroke="#040608" strokeWidth="1.5" />
      ))}

      {/* axis labels */}
      <text x="36" y="396" fontSize="9.5" fill="#757f8d" fontFamily="var(--font-mono)">
        $1k
      </text>
      <text x="384" y="396" textAnchor="end" fontSize="9.5" fill="#757f8d" fontFamily="var(--font-mono)">
        sale size (log) → $1M
      </text>
      <text x="30" y="383" textAnchor="end" fontSize="9.5" fill="#757f8d" fontFamily="var(--font-mono)">
        0%
      </text>
      <text x="30" y="192" textAnchor="end" fontSize="9.5" fill="#757f8d" fontFamily="var(--font-mono)">
        5%
      </text>
      <text x="30" y="39" textAnchor="end" fontSize="9.5" fill="#757f8d" fontFamily="var(--font-mono)">
        9%
      </text>
    </svg>
  );
}
