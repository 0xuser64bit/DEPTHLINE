import Link from "next/link";
import { Brand } from "@/components/brand";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <Brand />
      </header>
      <main className="flex flex-1 flex-col items-start justify-center py-24">
        <span className="label text-signal">404</span>
        <h1 className="mt-3 text-[28px] font-medium tracking-tight text-ink">No such sounding.</h1>
        <p className="mt-3 max-w-md text-[13px] leading-relaxed text-ink-dim">
          The page you asked for does not exist. If you were looking for an asset, paste its mint on the front page
          and run a preflight.
        </p>
        <Link
          href="/"
          className="label mt-6 border border-rule-strong px-3 py-2 text-ink-dim hover:border-signal/50 hover:text-signal"
        >
          ← back to search
        </Link>
      </main>
    </div>
  );
}
