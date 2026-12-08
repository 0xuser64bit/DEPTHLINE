import { Spinner } from "@/components/ui/display";

/**
 * Streamed shell while the server resolves the mint. Matches the workbench's
 * ruling so there is no layout shift when the real dossier arrives.
 */
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <span className="h-5 w-40 animate-pulse bg-rule/50" />
        <span className="h-4 w-28 animate-pulse bg-rule/50" />
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col items-center justify-center gap-3 py-32">
        <Spinner className="size-5" />
        <p className="text-[13px] text-ink-dim">verifying mint onchain…</p>
      </main>
    </div>
  );
}
