import { SiteHeader, CONTAINER } from "@/components/shell/site-header";
import { SiteFooter } from "@/components/shell/site-footer";
import { ButtonLink } from "@/components/ui/button";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" tabIndex={-1} className={cn(CONTAINER, "flex flex-1 flex-col justify-center py-24")}>
        <p className="hydro text-lg text-ink-3">No soundings at this position</p>
        <h1 className="title-wide mt-2 text-4xl font-semibold text-ink">This page doesn’t exist.</h1>
        <p className="mt-4 max-w-md text-base text-ink-2">
          The address may be mistyped or the page may have moved. Start a new preflight from the home page.
        </p>
        <div className="mt-8">
          <ButtonLink href="/" variant="primary" size="lg">
            <ArrowLeftIcon size={18} />
            Back to home
          </ButtonLink>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
