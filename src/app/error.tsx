"use client";

import { useEffect } from "react";
import { SiteHeader, CONTAINER } from "@/components/shell/site-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { RetryIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

/**
 * Route-level failure boundary: say what broke, offer the retry, keep the
 * way home. The digest is shown so a report can be traced in server logs.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" tabIndex={-1} className={cn(CONTAINER, "flex flex-1 flex-col justify-center py-24")}>
        <h1 className="title-wide text-3xl font-semibold text-ink">This view didn’t load.</h1>
        <p className="mt-3 max-w-lg text-base text-ink-2">
          Something failed while rendering the page. Retrying usually works; if it keeps failing, start again from the
          home page.
        </p>
        {error.digest ? <p className="mt-3 text-sm text-ink-3">Reference: <span className="addr">{error.digest}</span></p> : null}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" onClick={reset}>
            <RetryIcon size={18} />
            Try again
          </Button>
          <ButtonLink href="/" variant="secondary" size="lg">
            Back to home
          </ButtonLink>
        </div>
      </main>
    </div>
  );
}
