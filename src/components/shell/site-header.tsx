import Link from "next/link";
import { Brand } from "@/components/brand";
import { SearchCommand } from "./search-command";
import { ThemeToggle } from "./theme-toggle";
import { cn } from "@/lib/cn";

/** The page column every surface shares. */
export const CONTAINER = "mx-auto w-full max-w-[1240px] px-4 sm:px-8";

/**
 * One header for every page: the mark, the method reference, search (⌘K),
 * and the day/night switch. Nothing here changes between routes, so moving
 * from the landing into a preflight never swaps the chrome under the reader.
 */
export function SiteHeader({ current }: { current?: "method" }) {
  return (
    <header className="no-print border-b border-line">
      <div className={cn(CONTAINER, "flex h-16 items-center gap-2")}>
        <Brand />
        <nav aria-label="Primary" className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/method"
            aria-current={current === "method" ? "page" : undefined}
            className={cn(
              "flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors duration-150",
              current === "method" ? "text-ink" : "text-ink-2 hover:bg-ink/[0.06] hover:text-ink",
            )}
          >
            Method
          </Link>
          <SearchCommand />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
