import Link from "next/link";
import { Brand } from "@/components/brand";

/**
 * Shared chrome for the analyze route and its loading shell, so the
 * transition into the workbench never swaps one header for another.
 */
export function AnalyzeHeader() {
  return (
    <header className="flex items-center justify-between border-b border-rule py-4">
      <Brand />
      <div className="flex items-center gap-4">
        <span className="label hidden sm:inline">collateral preflight</span>
        <Link href="/" className="label hover:text-ink">
          new search
        </Link>
      </div>
    </header>
  );
}
