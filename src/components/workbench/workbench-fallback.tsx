import { Spinner } from "@/components/ui/display";

/** Static prerender fallback for the dynamic mint route. */
export function WorkbenchFallback() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-32">
      <Spinner className="size-5" />
      <p className="text-sm text-paper-dim">loading preflight…</p>
    </div>
  );
}
