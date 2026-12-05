import { cn } from "@/lib/cn";

const variants = {
  solid:
    "bg-amber text-ink-950 font-medium hover:bg-amber-bright disabled:opacity-40 disabled:hover:bg-amber",
  outline:
    "border border-ink-500 text-paper hover:border-amber hover:text-amber-bright disabled:opacity-40",
  ghost: "text-paper-dim hover:text-paper hover:bg-ink-700/60 disabled:opacity-40",
} as const;

const sizes = {
  sm: "h-7 px-2.5 text-xs gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
  lg: "h-11 px-5 text-[15px] gap-2",
} as const;

export function Button({
  variant = "solid",
  size = "md",
  className,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center rounded-md transition-colors select-none",
        "disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "num h-9 w-full rounded-md border border-ink-600 bg-ink-850 px-3 text-sm text-paper",
        // no focus:outline-none: the global :focus-visible outline is the
        // keyboard indicator and must not be suppressed on inputs
        "placeholder:text-paper-mute focus:border-amber/70",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cn(
          "h-9 w-full appearance-none rounded-md border border-ink-600 bg-ink-850 pr-8 pl-2.5 text-sm text-paper",
          "focus:border-amber/70 [&>option]:bg-ink-850",
          className,
        )}
        {...props}
      />
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-paper-mute"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Label({
  children,
  hint,
  htmlFor,
}: {
  children: React.ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 flex items-baseline justify-between text-[11px] font-medium tracking-[0.08em] text-paper-mute uppercase"
    >
      <span>{children}</span>
      {hint ? <span className="tracking-normal normal-case opacity-70">{hint}</span> : null}
    </label>
  );
}
