import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { METHOD_SECTIONS, NON_GOALS } from "@/lib/method-content";

export const metadata: Metadata = {
  title: "Method — DEPTHLINE",
  description:
    "Every formula, unit, and failure rule behind DEPTHLINE. The instrument is deterministic and auditable — read the definitions it measures with.",
};

export default function MethodPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <Brand />
        <Link href="/" className="label hover:text-ink">
          ← back
        </Link>
      </header>

      <main id="main" className="flex-1 pb-16">
        <section className="border-b border-rule py-12">
          <p className="label text-signal">Method reference</p>
          <h1 className="mt-3 max-w-3xl text-[30px] leading-tight font-medium tracking-tight text-ink sm:text-[36px]">
            Every number, and the definition it was measured with.
          </h1>
          <p className="mt-4 max-w-2xl text-[13.5px] leading-relaxed text-ink-dim">
            DEPTHLINE is deterministic: given the same inputs it computes the same output, and every step is defined
            here. If a datum could not be measured, the method says so rather than filling the gap. This page is the
            instrument&apos;s specification, rendered alongside the product it defines.
          </p>
        </section>

        <div className="grid gap-x-10 gap-y-0 lg:grid-cols-[200px_1fr]">
          {/* contents rail */}
          <nav aria-label="Sections" className="hidden lg:block">
            <div className="sticky top-6 py-8">
              <span className="label">Contents</span>
              <ol className="mt-3 space-y-1.5">
                {METHOD_SECTIONS.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="group flex items-baseline gap-2.5 text-[12px]">
                      <span className="num text-[10.5px] text-signal">{s.n}</span>
                      <span className="text-ink-mute group-hover:text-ink">{s.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          </nav>

          {/* sections */}
          <div className="divide-y divide-rule border-t border-rule pt-0">
            {METHOD_SECTIONS.map((s) => (
              <article key={s.id} id={s.id} className="scroll-mt-6 py-8">
                <div className="flex items-baseline gap-3">
                  <span className="num text-[12px] text-signal">{s.n}</span>
                  <h2 className="text-[18px] font-medium tracking-tight text-ink">{s.title}</h2>
                </div>
                <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-ink-dim">{s.body}</p>

                {s.formulas && s.formulas.length > 0 ? (
                  <div className="mt-4 space-y-px border border-rule bg-panel">
                    {s.formulas.map((f, i) => (
                      <div
                        key={i}
                        className={`flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5 ${i > 0 ? "border-t border-rule" : ""}`}
                      >
                        <code className="num text-[12px] text-signal-bright">{f.expr}</code>
                        {f.note ? <span className="text-[11px] text-ink-mute">{f.note}</span> : null}
                      </div>
                    ))}
                  </div>
                ) : null}

                {s.rules && s.rules.length > 0 ? (
                  <ul className="mt-4 space-y-2">
                    {s.rules.map((r, i) => (
                      <li key={i} className="flex gap-2.5 text-[12.5px] leading-relaxed text-ink-dim">
                        <span className="mt-[7px] size-1 shrink-0 bg-signal" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
        </div>

        <section className="mt-6 border-t border-rule-strong pt-8">
          <h2 className="text-[15px] font-medium text-ink">Explicit non-goals</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {NON_GOALS.map((g, i) => (
              <li key={i} className="flex gap-2.5 border-l border-fail-dim pl-3 text-[12px] leading-relaxed text-ink-mute">
                {g}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-rule py-5">
        <span className="text-[11px] text-ink-mute">
          Data: CoinGecko (onchain) · Jupiter · Solana JSON-RPC — attributed per datum.
        </span>
        <span className="num text-[10.5px] text-ink-faint">read-only · no wallet, no transactions</span>
      </footer>
    </div>
  );
}
