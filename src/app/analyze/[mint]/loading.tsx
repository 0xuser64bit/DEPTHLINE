import { AnalyzeHeader } from "@/components/workbench/analyze-header";
import { Spinner } from "@/components/ui/display";

/**
 * Streamed shell while the server resolves the mint. It mirrors the
 * destination exactly (same header, same spinner copy) so the ~300ms
 * transition does not flash a different-looking skeleton.
 */
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <AnalyzeHeader />
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col items-center justify-center gap-3 py-32">
        <Spinner className="size-5" />
        <p className="text-[13px] text-ink-dim">Verifying mint onchain…</p>
      </main>
    </div>
  );
}
