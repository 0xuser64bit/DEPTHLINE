import { CONTAINER } from "@/components/shell/site-header";
import { cn } from "@/lib/cn";

/**
 * The workbench's first frame, sketched at the size of what replaces it: the
 * asset band, the question, the empty reading plate and the dossier column.
 * Shared by the route's loading.tsx and the client's verifying state so the
 * page never flashes between two different placeholders, and the layout does
 * not jump when the real content lands.
 */
export function AssetSkeleton({ message = "Verifying the mint onchain…" }: { message?: string }) {
  return (
    <main id="main" tabIndex={-1} className="flex-1" aria-busy="true">
      <p role="status" className="sr-only">
        {message}
      </p>
      <div aria-hidden="true">
        <div className="border-b border-line bg-sheet">
          <div className={cn(CONTAINER, "flex flex-wrap items-start justify-between gap-x-10 gap-y-6 py-7 sm:py-9")}>
            <div className="flex min-w-0 flex-[1_1_22rem] items-start gap-4 sm:gap-5">
              <div className="skeleton size-12 shrink-0 rounded-full sm:size-14" />
              <div className="min-w-0 flex-1">
                <div className="skeleton h-9 w-40 sm:h-10" />
                <div className="skeleton mt-3 h-4 w-80 max-w-full" />
                <div className="mt-4 flex gap-2">
                  <div className="skeleton h-6 w-40 rounded-full" />
                  <div className="skeleton h-6 w-32 rounded-full" />
                </div>
              </div>
            </div>
            <div className="hidden space-y-2 text-right sm:block">
              <div className="skeleton ml-auto h-3.5 w-24" />
              <div className="skeleton ml-auto h-7 w-28" />
            </div>
          </div>
        </div>

        <div className={cn(CONTAINER, "grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_20.5rem] lg:gap-10 lg:py-10")}>
          <div className="min-w-0 space-y-6">
            <div className="rounded-xl border border-line bg-sheet px-5 py-6 sm:px-7">
              <div className="skeleton h-3.5 w-24" />
              <div className="skeleton mt-5 h-8 w-full max-w-xl" />
              <div className="skeleton mt-3 h-8 w-2/3 max-w-sm" />
              <div className="mt-6 flex gap-2 overflow-hidden">
                <div className="skeleton h-8 w-36 shrink-0 rounded-full" />
                <div className="skeleton h-8 w-48 shrink-0 rounded-full" />
                <div className="skeleton h-8 w-44 shrink-0 rounded-full" />
              </div>
              <div className="mt-6 flex items-center gap-4 border-t border-line pt-6">
                <div className="skeleton h-12 w-40 rounded-md" />
                <div className="skeleton h-3.5 w-56 max-w-full" />
              </div>
            </div>
            <div className="rounded-xl border border-line bg-sheet px-5 py-6 sm:px-7">
              <div className="skeleton h-6 w-44" />
              <div className="skeleton mt-3 h-4 w-full max-w-lg" />
              <div className="skeleton mt-6 aspect-[2.2/1] w-full rounded-xs" />
            </div>
          </div>
          <div className="space-y-4">
            {[5, 4, 2].map((rows, i) => (
              <div key={i} className="rounded-lg border border-line bg-sheet px-5 py-4">
                <div className="skeleton h-4 w-20" />
                <div className="mt-4 space-y-3.5">
                  {Array.from({ length: rows }, (_, r) => (
                    <div key={r} className="flex justify-between gap-6">
                      <div className="skeleton h-3.5 w-24" />
                      <div className="skeleton h-3.5 w-16" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
