import Link from "next/link";
import { MintSearch } from "@/components/mint-search";
import { PROVENANCE_METHODS } from "@/components/method-notes";

const SAMPLES = [
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", note: "deep, multi-venue liquidity" },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", note: "mid-tier, single-venue skew" },
  { mint: "74SBV4zDXxTRgv1pEMoECskKBkZHc2yGPnc7GYVepump", symbol: "swarms", note: "long-tail, thin book" },
];

export default function Landing() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 pb-16">
      <header className="flex items-center justify-between py-5">
        <div className="flex items-baseline gap-2">
          <Link href="/" className="font-display text-xl tracking-tight text-paper">
            DEPTH<span className="text-amber">LINE</span>
          </Link>
          <span className="text-[10px] tracking-[0.14em] text-paper-mute uppercase">collateral preflight</span>
        </div>
        <nav className="flex gap-4 text-xs text-paper-dim">
          <Link href="/#method" className="hover:text-amber">method</Link>
          <a href="https://github.com" className="hover:text-amber">source</a>
        </nav>
      </header>

      <main className="flex-1">
        <section className="gridlines relative mt-6 rounded-xl border border-ink-700 px-6 py-14 sm:px-10">
          <p className="mb-3 text-[11px] font-medium tracking-[0.18em] text-amber uppercase">
            Before a token becomes collateral
          </p>
          <h1 className="font-display max-w-2xl text-[40px] leading-[1.08] text-paper sm:text-[52px]">
            Can this asset actually be liquidated — at the size your exposure implies?
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-paper-dim">
            Lending markets admit collateral based on price oracles. Oracles measure what a token is
            worth — not whether a defaulted position can be sold. DEPTHLINE measures{" "}
            <span className="text-paper">executable liquidation capacity</span>: live quotes across
            Solana venues, sized to your exposure, constrained by the execution cost you accept.
          </p>
          <div className="mt-8 max-w-xl">
            <MintSearch />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <a
                key={s.mint}
                href={`/analyze/${s.mint}`}
                className="num group flex items-baseline gap-2 rounded-md border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-xs text-paper-dim transition-colors hover:border-amber/50 hover:text-paper"
              >
                <span className="text-amber">{s.symbol}</span>
                <span className="text-paper-mute">{s.note}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-3">
          <Feature
            title="Quotes, not reserves"
            body="Pool TVL overstates what can be sold. Every size is priced with live executable quotations — Metis onchain DEX routing and the aggregated lane (RFQ included) reported separately, never blended."
          />
          <Feature
            title="Sized to the decision"
            body="State the exposure, the debt asset, and the impact constraint you would tolerate in liquidation. DEPTHLINE reports the largest sale that fits — and exactly what remains uncovered."
          />
          <Feature
            title="Evidence with provenance"
            body="Onchain facts, provider market data, derived calculations, and your assumptions are labeled separately on every number. Absent data is reported as absent."
          />
        </section>

        <section id="method" className="mt-12 panel px-6 py-6">
          <h2 className="font-display text-xl text-paper">How the preflight works</h2>
          <ol className="mt-4 grid gap-3 text-sm text-paper-dim sm:grid-cols-2">
            {[
              "Verify the mint onchain — decimals, supply, mint & freeze authorities.",
              "Discover liquidity: pools per venue, reserves, volumes, realized volatility.",
              "Size the ladder to your exposure and quote each rung live.",
              "Compute total execution cost per size against sourced reference prices.",
              "Bound capacity: largest passing size, cliff location, uncovered remainder.",
              "Assemble the evidence report — with everything that could not be measured.",
            ].map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="num text-amber">{String(i + 1).padStart(2, "0")}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="mt-5 grid gap-2 border-t border-ink-700 pt-4">
            {PROVENANCE_METHODS.map((m) => (
              <p key={m.label} className="text-xs text-paper-mute">
                <span className="text-paper-dim">{m.label}:</span> {m.body}
              </p>
            ))}
          </div>
          <p className="mt-4 border-t border-ink-700 pt-4 text-xs leading-relaxed text-paper-mute">
            DEPTHLINE is an analysis instrument, not an oracle, not a risk model, and not a
            recommendation. Quotations are point-in-time observations. Capacity claims are bounded by
            tested sizes. No composite score is produced — curators should read the evidence.
          </p>
        </section>
      </main>

      <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-ink-700 pt-5 text-[11px] text-paper-mute">
        <span>
          Data: CoinGecko (onchain) · Jupiter Swap/Price/Token APIs · Solana JSON-RPC — attributed per
          datum in the report.
        </span>
        <span className="num">v1 · read-only · no wallet, no transactions</span>
      </footer>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="panel-inset px-4 py-4">
      <h3 className="text-sm font-medium text-paper">{title}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-paper-dim">{body}</p>
    </div>
  );
}
