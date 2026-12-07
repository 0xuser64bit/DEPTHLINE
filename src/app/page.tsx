import Link from "next/link";
import { MintSearch } from "@/components/mint-search";
import { RecentPreflights } from "@/components/recents";
import { Brand } from "@/components/brand";
import { Frame } from "@/components/ui/frame";
import { PROVENANCE_METHODS } from "@/components/method-notes";
import { CommandPalette } from "@/components/command-palette";
import { SAMPLES } from "@/lib/samples";

export default function Landing() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <Brand />
        <nav className="flex items-center gap-5">
          <a href="#how" className="label hover:text-ink">
            how it works
          </a>
          <Link href="/method" className="label hover:text-ink">
            method
          </Link>
          <span className="num hidden items-center gap-1 border border-rule-strong px-2 py-1 text-[10px] text-ink-mute sm:inline-flex">
            <kbd className="text-ink-faint">⌘K</kbd> to search
          </span>
        </nav>
      </header>
      <CommandPalette samples={[...SAMPLES]} />

      <main id="main" className="flex-1">
        {/* ---- thesis -------------------------------------------------------- */}
        <section className="grid gap-8 py-14 lg:grid-cols-[1.15fr_0.85fr] lg:py-20">
          <div className="flex flex-col justify-center">
            <p className="label mb-4 text-signal">Collateral preflight · Solana lending</p>
            <h1 className="max-w-2xl text-[34px] leading-[1.08] font-medium tracking-tight text-ink sm:text-[42px]">
              Before a token becomes collateral, measure whether it can be sold.
            </h1>
            <p className="mt-5 max-w-xl text-[14px] leading-relaxed text-ink-dim">
              Oracles price what a token is <em className="text-ink not-italic">worth</em>. They say nothing about
              whether a defaulted position can be <em className="text-ink not-italic">sold</em>. DEPTHLINE sounds
              the market — live quotations at the exact size your exposure implies — and reports the largest sale
              that fits your execution-cost constraint, the cliff where it breaks, and everything it could not measure.
            </p>
            <div className="mt-7 max-w-xl">
              <MintSearch />
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="label mr-1">try</span>
              {SAMPLES.map((s) => (
                <Link
                  key={s.mint}
                  href={`/analyze/${s.mint}`}
                  className="group flex items-baseline gap-2 border border-rule-strong bg-panel-2 px-2.5 py-1.5 transition-colors hover:border-signal/50"
                >
                  <span className="num text-[11.5px] font-medium text-signal">{s.symbol}</span>
                  <span className="text-[11px] text-ink-mute group-hover:text-ink-dim">{s.note}</span>
                </Link>
              ))}
            </div>
            <RecentPreflights />
          </div>

          {/* ---- the shape of the product, drawn small --------------------- */}
          <Frame ticked className="flex flex-col justify-between p-5">
            <div className="flex items-center justify-between">
              <span className="label">the reading</span>
              <span className="num text-[10px] text-ink-faint">cost vs sale size</span>
            </div>
            <ShelfGlyph />
            <div className="mt-4 space-y-2.5 border-t border-rule pt-4">
              <LegendRow color="bg-signal" title="Executable shelf" body="sizes that clear within your constraint" />
              <LegendRow color="bg-fail" title="The cliff" body="where a liquidation stops being economic" />
              <LegendRow color="bg-route" title="Uncovered exposure" body="the remainder with no acceptable exit" />
            </div>
          </Frame>
        </section>

        {/* ---- what it is / is not --------------------------------------- */}
        <h2 className="sr-only">What DEPTHLINE measures</h2>
        <section className="grid gap-px border border-rule bg-rule sm:grid-cols-3">
          <Thesis
            n="01"
            title="Quotes, not reserves"
            body="Pool TVL overstates what can be sold. Every rung is a live executable quotation — the onchain DEX lane and the aggregated/RFQ lane reported separately, never blended."
          />
          <Thesis
            n="02"
            title="Sized to the decision"
            body="You state the exposure, the debt asset, and the cost you would tolerate at liquidation. DEPTHLINE reports the largest sale that fits — and exactly what remains uncovered."
          />
          <Thesis
            n="03"
            title="Evidence, with provenance"
            body="Chain facts, provider data, derived math, and your own assumptions are labelled separately on every number. Absent data is reported as absent — never estimated."
          />
        </section>

        {/* ---- method ----------------------------------------------------- */}
        <section id="how" className="scroll-mt-6 py-14">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="label text-signal">The preflight</p>
              <h2 className="mt-3 text-[24px] font-medium tracking-tight text-ink">
                A sound line, run end to end.
              </h2>
              <p className="mt-3 max-w-md text-[13px] leading-relaxed text-ink-dim">
                Six ordered stages. Each one adds evidence; none of them invent it. When a stage cannot be measured,
                it says so and the report carries the gap forward.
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
                  <span className="num flex items-start justify-center border-r border-rule py-4 text-[12px] text-signal">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="px-4 py-3.5">
                    <h3 className="text-[13px] font-medium text-ink">{s.title}</h3>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-mute">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <p className="mt-8 max-w-3xl border-l-2 border-signal-dim pl-4 text-[12px] leading-relaxed text-ink-mute">
            DEPTHLINE is an analysis instrument — not an oracle, not a risk model, not a recommendation. Quotations
            are point-in-time observations. Capacity claims are bounded by the sizes actually tested. No composite
            score is produced: read the evidence.{" "}
            <Link href="/method" className="text-signal underline decoration-signal/40 underline-offset-2 hover:decoration-signal">
              Read the full method →
            </Link>
          </p>
        </section>
      </main>

      <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule py-5">
        <span className="text-[11px] text-ink-mute">
          Data: CoinGecko (onchain) · Jupiter Swap/Price/Token APIs · Solana JSON-RPC — attributed per datum.
        </span>
        <span className="num text-[10.5px] text-ink-faint">v1 · read-only · no wallet, no transactions</span>
      </footer>
    </div>
  );
}

const STAGES = [
  { title: "Verify the mint onchain", body: "decimals, supply, mint & freeze authorities — SPL vs Token-2022." },
  { title: "Map market structure", body: "pools per venue, reserves, volume, realized volatility." },
  { title: "Size the scenario", body: "exposure, debt asset, and the execution-cost constraint you accept." },
  { title: "Quote the ladder", body: "a live quotation at each rung, streamed as it lands." },
  { title: "Bound the capacity", body: "largest passing size, the cliff, and the uncovered remainder." },
  { title: "Assemble the assessment", body: "deterministic findings — carried with everything that could not be measured." },
];

function Thesis({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="bg-panel p-5">
      <span className="num text-[11px] text-signal">{n}</span>
      <h3 className="mt-3 text-[13.5px] font-medium text-ink">{title}</h3>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-mute">{body}</p>
    </div>
  );
}

function LegendRow({ color, title, body }: { color: string; title: string; body: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className={`mt-1 size-2 shrink-0 ${color}`} />
      <div>
        <span className="text-[11.5px] font-medium text-ink-dim">{title}</span>
        <span className="text-[11.5px] text-ink-mute"> — {body}</span>
      </div>
    </div>
  );
}

/** A compact drawing of the shelf→cliff reading, as the landing's visual thesis. */
function ShelfGlyph() {
  const pts = [
    [0, 58],
    [46, 52],
    [92, 44],
    [138, 30],
    [166, 20],
    [186, 44],
    [210, 96],
    [240, 150],
  ];
  const d = pts.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px},${py}`).join(" ");
  return (
    <svg viewBox="0 0 256 176" className="my-4 w-full" role="img" aria-label="Execution cost rising slowly across the executable shelf, then dropping sharply past the constraint — the cliff.">
      <defs>
        <linearGradient id="shelf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eaa23c" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#eaa23c" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[24, 56, 88, 120, 152].map((yy) => (
        <line key={yy} x1="0" x2="256" y1={yy} y2={yy} stroke="#1a2128" />
      ))}
      {/* shelf fill */}
      <path d={`${d} L240,176 L0,176 Z`} fill="url(#shelf)" />
      {/* constraint */}
      <line x1="0" x2="256" y1="96" y2="96" stroke="#eaa23c" strokeWidth="1" strokeDasharray="5 4" />
      <text x="256" y="90" textAnchor="end" fontSize="9" fill="#f6c368" fontFamily="var(--font-mono)">
        constraint
      </text>
      {/* curve */}
      <path d={d} fill="none" stroke="#eaa23c" strokeWidth="1.6" />
      {pts.map(([px, py], i) => (
        <circle key={i} cx={px} cy={py} r="2.6" fill={py > 96 ? "#e1616e" : "#eaa23c"} stroke="#050709" strokeWidth="1" />
      ))}
    </svg>
  );
}
