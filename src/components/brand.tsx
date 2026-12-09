import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * The mark is the product's reading in miniature: a depth line that holds a
 * shallow shelf, then breaks and drops. A sounding sits at the break — the
 * exact point Depthline exists to find.
 */
export function DepthMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("size-6 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <rect width="24" height="24" rx="6" fill="var(--sea)" />
      <path
        d="M4 8.75h7.4c1.3 0 2.1.7 2.6 1.9l3.2 8.6"
        fill="none"
        stroke="var(--on-sea)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="11.4" cy="8.75" r="2.1" fill="var(--on-sea)" />
    </svg>
  );
}

export function Brand({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn("group -mx-1 flex items-center gap-2.5 rounded-md px-1 py-1", className)}
      aria-label="Depthline home"
    >
      <DepthMark />
      <span className="title-wide text-[1.0625rem] font-semibold tracking-tight text-ink">Depthline</span>
    </Link>
  );
}
