import { CONTAINER } from "@/components/shell/site-header";
import { cn } from "@/lib/cn";

/**
 * The workbench's first frame: the asset header and the question, sketched.
 * Shared by the route's loading.tsx and the client's verifying state so the
 * page never flashes between two different placeholders.
 */
export function AssetSkeleton({ message = "Verifying the mint onchain…" }: { message?: string }) {
  return (
    <main id="main" tabIndex={-1} className="flex-1" aria-busy="true">
      <div className="border-b border-line bg-sheet">
        <div className={cn(CONTAINER, "flex items-center gap-4 py-6")}>
          <div className="skeleton size-12 rounded-full" />
          <div className="flex-1 space-y-2.5">
            <div className="skeleton h-6 w-44" />
            <div className="skeleton h-4 w-72 max-w-full" />
          </div>
        </div>
      </div>
      <div className={cn(CONTAINER, "py-8")}>
        <div className="skeleton h-28 w-full rounded-lg" />
        <p role="status" className="mt-6 text-sm text-ink-3">
          {message}
        </p>
      </div>
    </main>
  );
}
