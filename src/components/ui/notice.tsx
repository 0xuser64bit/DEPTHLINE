import { cn } from "@/lib/cn";
import { AlertIcon, InfoIcon } from "./icons";

/**
 * Notice — a system message with an optional way forward. Failures say what
 * broke and what to do next; they never apologise and never dead-end.
 */
const TONE = {
  info: { box: "border-line-2 bg-sheet", icon: "text-sea-ink", title: "text-ink" },
  caution: { box: "border-caution/35 bg-caution-wash", icon: "text-caution", title: "text-ink" },
  hazard: { box: "border-hazard/35 bg-hazard-wash", icon: "text-hazard", title: "text-ink" },
} as const;

export function Notice({
  tone = "info",
  title,
  children,
  action,
  className,
  role,
}: {
  tone?: keyof typeof TONE;
  title: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  const t = TONE[tone];
  return (
    <div
      role={role ?? (tone === "hazard" ? "alert" : "status")}
      className={cn("flex flex-wrap items-start gap-x-3 gap-y-3 rounded-lg border px-4 py-3.5", t.box, className)}
    >
      {tone === "info" ? (
        <InfoIcon size={18} className={cn("mt-px", t.icon)} />
      ) : (
        <AlertIcon size={18} className={cn("mt-px", t.icon)} />
      )}
      <div className="min-w-0 flex-1 basis-56">
        <p className={cn("text-sm font-semibold", t.title)}>{title}</p>
        {children ? <div className="mt-0.5 text-sm text-ink-2">{children}</div> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2 self-center">{action}</div> : null}
    </div>
  );
}

/**
 * A spinner that announces itself; `label={null}` makes it decorative (its context speaks).
 * Without a className it is 16px in the muted ink: its SVG fills its box, so
 * an unsized spinner in a flex row would otherwise grow to the row's width.
 */
export function Spinner({ className, label = "Loading" }: { className?: string; label?: string | null }) {
  return (
    <span
      role={label === null ? undefined : "status"}
      aria-label={label ?? undefined}
      aria-hidden={label === null ? true : undefined}
      className={cn("inline-flex shrink-0", className ?? "size-4 text-ink-3")}
    >
      <svg viewBox="0 0 20 20" className="size-full animate-spin motion-reduce:animate-none" aria-hidden="true">
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
        <path d="M10 2.5a7.5 7.5 0 0 1 7.5 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-line-2 bg-sheet-2 px-1 font-sans text-2xs font-medium text-ink-3",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
