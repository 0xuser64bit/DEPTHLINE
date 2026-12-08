"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { ErrorNote } from "@/components/ui/display";

/**
 * Route-level failure boundary. The instrument fails honestly: state what
 * broke, offer retry, keep the way home.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Surface the error to the browser console for debugging; the UI copy
    // stays honest and non-alarming.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <Brand />
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col items-start justify-center py-24">
        <h1 className="sr-only">This view failed to load</h1>
        <div className="w-full max-w-md">
          <ErrorNote
            title="This view failed to load"
            detail={error.digest ? `reference: ${error.digest}` : error.message}
          />
        </div>
        <div className="mt-5 flex items-center gap-4">
          <button
            type="button"
            onClick={reset}
            className="label border border-rule-strong px-3 py-2 text-ink-dim hover:border-signal/50 hover:text-signal"
          >
            retry
          </button>
          <Link href="/" className="label text-signal hover:underline">
            ← back to search
          </Link>
        </div>
      </main>
    </div>
  );
}
