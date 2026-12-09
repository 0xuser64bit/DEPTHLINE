import type { Metadata } from "next";
import { SiteHeader, CONTAINER } from "@/components/shell/site-header";
import { SiteFooter } from "@/components/shell/site-footer";
import { MethodToc } from "@/components/method-toc";
import { DepthProfile } from "@/components/depth/depth-profile";
import { SOURCE_LABEL, SourceGlyph } from "@/components/ui/tag";
import { CloseIcon } from "@/components/ui/icons";
import { METHOD_SECTIONS, NON_GOALS } from "@/lib/method-content";
import { EXAMPLE_CAPACITY, EXAMPLE_ROWS, EXAMPLE_SCENARIO } from "@/lib/example-reading";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Method — Depthline",
  description:
    "Every formula, unit and failure rule behind Depthline: deterministic, auditable, and defined before it measures.",
  alternates: { canonical: "/method" },
};

export default function MethodPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader current="method" />

      <main id="main" tabIndex={-1} className="flex-1">
        <section className="border-b border-line bg-sheet">
          <div className={cn(CONTAINER, "py-14 sm:py-20")}>
            <h1 className="title-xwide max-w-4xl text-4xl font-semibold text-ink sm:text-5xl">
              How every number is made.
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-ink-2">
              The same inputs always produce the same reading, and every step between them is defined here. Where
              something can’t be measured, this page says what happens instead of filling the gap.
            </p>
          </div>
        </section>

        <div className={cn(CONTAINER, "grid gap-12 py-12 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16 lg:py-16")}>
          <div className="hidden lg:block">
            <MethodToc sections={METHOD_SECTIONS.map(({ id, n, title }) => ({ id, n, title }))} />
          </div>

          <div className="min-w-0 max-w-3xl">
            {METHOD_SECTIONS.map((s, i) => (
              <article
                key={s.id}
                id={s.id}
                aria-labelledby={`${s.id}-h`}
                className={cn("scroll-mt-8", i > 0 && "mt-14 border-t border-line pt-12")}
              >
                <h2 id={`${s.id}-h`} className="title-wide text-2xl font-semibold text-ink">
                  {s.title}
                </h2>
                <p className="mt-3 text-base text-ink-2">{s.body}</p>

                {s.figure ? (
                  <figure className="mt-6 rounded-xl border border-line bg-sheet px-3 pt-5 pb-4 sm:px-5">
                    <DepthProfile
                      rows={EXAMPLE_ROWS}
                      scenario={EXAMPLE_SCENARIO}
                      capacityUsd={EXAMPLE_CAPACITY}
                      state="done"
                      annotate
                      compact
                      title="Illustrative depth profile"
                    />
                    <figcaption className="mt-3 px-2 text-sm text-ink-3">
                      Illustrative. Capacity is the last sounding that cleared the limit; the cliff is the first that
                      didn’t. Nothing between soundings is assumed.
                    </figcaption>
                  </figure>
                ) : null}

                {s.formulas?.length ? (
                  <div className="mt-6 overflow-hidden rounded-lg border border-line bg-sheet">
                    {s.formulas.map((f, j) => (
                      <div
                        key={j}
                        className={cn(
                          "flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3.5",
                          j > 0 && "border-t border-line",
                        )}
                      >
                        <code className="addr text-sm text-sea-ink">{f.expr}</code>
                        {f.note ? <span className="text-sm text-ink-3">{f.note}</span> : null}
                      </div>
                    ))}
                  </div>
                ) : null}

                {s.sources?.length ? (
                  <dl className="mt-6 divide-y divide-line rounded-lg border border-line bg-sheet">
                    {s.sources.map((src) => (
                      <div key={src.kind} className="grid grid-cols-[1.25rem_7.5rem_1fr] items-baseline gap-3 px-5 py-3 max-sm:grid-cols-[1.25rem_1fr]">
                        <SourceGlyph kind={src.kind} className="translate-y-[-1px]" />
                        <dt className="text-sm font-semibold text-ink">{SOURCE_LABEL[src.kind]}</dt>
                        <dd className="text-sm text-ink-2 max-sm:col-start-2">{src.body}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}

                {s.rules?.length ? (
                  <ul className="mt-6 space-y-2.5">
                    {s.rules.map((r, j) => (
                      <li key={j} className="flex gap-3 text-base text-ink-2">
                        <span aria-hidden="true" className="mt-[0.6em] h-px w-3 shrink-0 bg-ink-4" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}

            <section aria-labelledby="nongoals-h" className="mt-16 rounded-xl border border-line bg-sheet px-6 py-6 sm:px-8">
              <h2 id="nongoals-h" className="title-wide text-xl font-semibold text-ink">
                Out of scope, by design
              </h2>
              <ul className="mt-4 space-y-2.5">
                {NON_GOALS.map((g) => (
                  <li key={g} className="flex gap-3 text-base text-ink-2">
                    <CloseIcon size={16} className="mt-1 shrink-0 text-ink-4" />
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
