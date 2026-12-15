import type { Metadata } from "next";
import Link from "next/link";
import { MintSearch } from "@/components/mint-search";
import { StartPoints } from "@/components/recents";
import { SiteHeader, CONTAINER } from "@/components/shell/site-header";
import { SiteFooter } from "@/components/shell/site-footer";
import { DepthProfile } from "@/components/depth/depth-profile";
import { CoverageBar } from "@/components/reading/coverage-bar";
import { Tag, SourceGlyph } from "@/components/ui/tag";
import { EXAMPLE_CAPACITY, EXAMPLE_CLIFF, EXAMPLE_ROWS, EXAMPLE_SCENARIO } from "@/lib/example-reading";
import { verdictCopy, VERDICT_META } from "@/lib/verdict-copy";
import { formatUsd } from "@/lib/calc/amount";
import { cn } from "@/lib/cn";
import type { Provenance } from "@/lib/types";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const example = verdictCopy({
  verdict: "capacity_partial",
  exposureUsd: EXAMPLE_SCENARIO.exposureUsd,
  limitPct: EXAMPLE_SCENARIO.impactConstraintPct,
  capacityUsd: EXAMPLE_CAPACITY,
  cliffUsd: EXAMPLE_CLIFF,
  debtSymbol: "USDC",
});

export default function Landing() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />

      <main id="main" tabIndex={-1} className="flex-1">
        {/* ---- the question ------------------------------------------------ */}
        <section className={cn(CONTAINER, "pt-12 pb-12 sm:pt-16 sm:pb-14")}>
          <div className="max-w-[46rem]">
            <h1 className="title-xwide text-4xl font-semibold text-ink sm:text-5xl lg:text-6xl">
              Prove it can be sold before you lend against it.
            </h1>
            <p className="mt-6 max-w-[38rem] text-lg text-ink-2">
              Search a Solana token by name, or paste its mint. Depthline quotes a live sale at every size up to your
              exposure, finds where the market stops paying, and shows how much of the position stays uncovered.
            </p>
            <div className="mt-9">
              <MintSearch />
            </div>
            <div className="mt-8">
              <StartPoints />
            </div>
          </div>
        </section>

        {/* ---- the reading, drawn ------------------------------------------ */}
        <section aria-labelledby="example-heading" className={cn(CONTAINER, "pb-20")}>
          <div className="overflow-hidden rounded-xl border border-line bg-sheet">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5 sm:px-7">
              <h2 id="example-heading" className="text-sm font-semibold text-ink">
                What a reading looks like
              </h2>
              <p className="text-sm text-ink-3">
                Illustrative example: {formatUsd(EXAMPLE_SCENARIO.exposureUsd, 0)} exposure into USDC, 5% limit
              </p>
            </div>
            <div className="px-5 pt-7 pb-6 sm:px-7 sm:pt-8">
              <Tag tone="caution">{VERDICT_META.capacity_partial.label}</Tag>
              <p className="title-wide mt-3 max-w-3xl text-2xl font-semibold text-ink sm:text-3xl">{example.headline}</p>
              <p className="mt-2 max-w-2xl text-base text-ink-2">{example.detail}</p>
              <div className="mt-6 max-w-3xl">
                <CoverageBar exposureUsd={EXAMPLE_SCENARIO.exposureUsd} capacityUsd={EXAMPLE_CAPACITY} untested={false} />
              </div>
              <div className="mt-8">
                <DepthProfile
                  rows={EXAMPLE_ROWS}
                  scenario={EXAMPLE_SCENARIO}
                  capacityUsd={EXAMPLE_CAPACITY}
                  state="done"
                  annotate
                  drawIn
                  title="Example depth profile"
                />
              </div>
            </div>
            <dl className="grid border-t border-line sm:grid-cols-3">
              <Readout
                term="Capacity"
                value={formatUsd(EXAMPLE_CAPACITY, 0)}
                body="The largest sale that cleared your limit. Observed, never extrapolated."
              />
              <Readout
                term="The cliff"
                value={formatUsd(EXAMPLE_CLIFF, 0)}
                body="The first size that broke the limit, pinned by bisecting between the last pass and first breach."
                className="sm:border-l"
              />
              <Readout
                term="Uncovered"
                value={formatUsd(EXAMPLE_SCENARIO.exposureUsd - EXAMPLE_CAPACITY, 0)}
                body="Exposure the market couldn’t absorb at your limit. This is the number a listing decision turns on."
                className="sm:border-l"
              />
            </dl>
          </div>
        </section>

        {/* ---- evidence, not a score --------------------------------------- */}
        <section aria-labelledby="evidence-heading" className="border-y border-line bg-sheet">
          <div className={cn(CONTAINER, "grid gap-10 py-16 sm:py-20 lg:grid-cols-[1fr_1.15fr] lg:gap-20")}>
            <div>
              <h2 id="evidence-heading" className="title-wide text-3xl font-semibold text-ink">
                Evidence, not a score.
              </h2>
              <p className="mt-4 max-w-md text-base text-ink-2">
                Depthline never blends sources into a rating. Every number carries the mark of where it came from, and
                anything it couldn’t measure is shown as missing — with the reason — instead of being estimated.
              </p>
              <p className="mt-4 max-w-md text-base text-ink-2">
                Reserves and executable size are different numbers, and are always shown apart. So are the onchain DEX
                lane and the aggregated lane, which can include market-maker inventory.
              </p>
              <Link href="/method" className="link mt-6 inline-block text-base font-medium">
                Read the full method
              </Link>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {SOURCES.map((s) => (
                <li key={s.kind} className="grid grid-cols-[1.25rem_8rem_1fr] items-baseline gap-3 py-3.5 max-sm:grid-cols-[1.25rem_1fr]">
                  <SourceGlyph kind={s.kind} className="size-2.5 translate-y-px" />
                  <span className="text-sm font-semibold text-ink">{s.label}</span>
                  <span className="text-sm text-ink-2 max-sm:col-start-2">{s.body}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---- how a preflight runs ----------------------------------------- */}
        <section aria-labelledby="how-heading" className={cn(CONTAINER, "py-16 sm:py-20")}>
          <h2 id="how-heading" className="title-wide text-3xl font-semibold text-ink">
            One preflight, about a minute.
          </h2>
          <p className="mt-3 max-w-xl text-base text-ink-2">
            Each step adds evidence and none invents it. If a step can’t complete, the report says so and carries the gap
            forward.
          </p>
          <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative border-t-2 border-ink pt-4">
                <span className="text-sm font-semibold text-ink-3 tnum">Step {i + 1}</span>
                <h3 className="mt-1 text-base font-semibold text-ink">{s.title}</h3>
                <p className="mt-1.5 text-sm text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-14 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-sheet px-6 py-5">
            <p className="min-w-0 flex-1 basis-80 text-base text-ink-2">
              <span className="font-semibold text-ink">Not an oracle, a risk score, or a recommendation.</span> Quotes are
              point-in-time and capacity is bounded by the sizes tested. You make the call; Depthline shows the evidence.
            </p>
            <Link href="/method" className="link text-sm font-medium">
              How every number is defined
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function Readout({ term, value, body, className }: { term: string; value: string; body: string; className?: string }) {
  return (
    <div className={cn("border-line px-5 py-5 max-sm:border-t max-sm:first:border-t-0 sm:px-7", className)}>
      <dt className="text-sm font-medium text-ink-3">{term}</dt>
      <dd className="title-wide mt-1 text-2xl font-semibold text-ink tnum">{value}</dd>
      <dd className="mt-1.5 text-sm text-ink-2">{body}</dd>
    </div>
  );
}

const SOURCES: { kind: Provenance["kind"]; label: string; body: string }[] = [
  { kind: "onchain", label: "Onchain", body: "Mint fields and token accounts read from Solana RPC. Checkable on any explorer." },
  { kind: "jupiter", label: "Jupiter", body: "Live executable quotes and reference prices, timestamped at retrieval." },
  { kind: "coingecko", label: "CoinGecko", body: "Pools, reserves, volume and price history from CoinGecko Onchain." },
  { kind: "derived", label: "Calculated", body: "Computed here from formulas published on the method page." },
  { kind: "user", label: "Your input", body: "Exposure, limit and ladder. They travel with the report." },
  { kind: "unavailable", label: "Unavailable", body: "Couldn’t be measured. Shown with the reason, never estimated." },
];

const STEPS = [
  { title: "Verify the mint", body: "Decimals, supply, and mint and freeze authorities, read onchain." },
  { title: "Map the market", body: "Pools, reserves, volume and realized volatility, by venue." },
  { title: "Ask your question", body: "Exposure, the asset you sell into, and the cost you’ll accept." },
  { title: "Take the soundings", body: "A live quote at every size, streamed as each one lands." },
  { title: "Read the result", body: "Capacity, the cliff, what stays uncovered — and every gap, labelled." },
];
