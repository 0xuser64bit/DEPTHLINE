import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Brand — the wordmark carries a sounding glyph: a horizontal line that breaks
 * and drops, the same shelf→cliff shape the product measures. It is the one
 * place the idea is allowed to be decorative, because it is the idea.
 */
export function Brand({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("group flex items-center gap-2.5", className)} aria-label="DEPTHLINE — home">
      <DepthMark />
      <span className="text-[15px] font-medium tracking-tight text-ink">
        DEPTH<span className="text-signal">LINE</span>
      </span>
    </Link>
  );
}

export function DepthMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 22 22"
      className={cn("size-[18px] shrink-0", className)}
      aria-hidden="true"
      fill="none"
    >
      <rect x="0.5" y="0.5" width="21" height="21" stroke="#2c3742" />
      {/* the sound line: holds, then drops */}
      <path d="M4 8h8" stroke="#f0a63e" strokeWidth="1.5" strokeLinecap="square" />
      <path d="M12 8l0 3" stroke="#f0a63e" strokeWidth="1.5" />
      <path d="M12 11l6 6" stroke="#f0a63e" strokeWidth="1.5" strokeLinecap="square" />
      <circle cx="12" cy="8" r="1.6" fill="#ffc76e" />
    </svg>
  );
}
