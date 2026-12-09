"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Contents for the method page. Marks the section being read (the last
 * heading to cross the upper third of the viewport) so the reader always
 * knows where they are in the specification.
 */
export function MethodToc({ sections }: { sections: { id: string; n: string; title: string }[] }) {
  const [active, setActive] = useState<string | null>(sections[0]?.id ?? null);

  useEffect(() => {
    const els = sections.map((s) => document.getElementById(s.id)).filter((e): e is HTMLElement => Boolean(e));
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting);
        const first = sections.find((s) => visible.get(s.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-15% 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);

  return (
    <nav aria-label="On this page" className="sticky top-8">
      <h2 className="text-sm font-semibold text-ink">On this page</h2>
      <ol className="mt-3 border-l border-line">
        {sections.map((s) => {
          const on = active === s.id;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={on ? "location" : undefined}
                className={cn(
                  "-ml-px flex items-baseline gap-2.5 border-l-2 py-1.5 pl-3.5 text-sm transition-colors duration-150",
                  on ? "border-sea font-medium text-ink" : "border-transparent text-ink-3 hover:text-ink",
                )}
              >
                <span aria-hidden="true" className={cn("w-4 text-xs tnum", on ? "text-sea-ink" : "text-ink-4")}>
                  {Number(s.n)}
                </span>
                {s.title}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
