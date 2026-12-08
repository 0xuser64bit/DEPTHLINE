import { cn } from "@/lib/cn";

/**
 * Controls on the instrument: square edges, one signal colour, no pills.
 * The primary action is the only solid-fill element on a screen.
 */
const variants = {
  primary:
    "bg-signal text-canvas hover:bg-signal-bright disabled:opacity-35 disabled:hover:bg-signal",
  outline:
    "border border-rule-strong text-ink hover:border-signal hover:text-signal-bright disabled:opacity-35",
  ghost: "text-ink-dim hover:text-ink hover:bg-panel-3 disabled:opacity-35",
} as const;

// Height/padding only — the type size and weight come from the `.label`
// register the button is built on, so a `text-*` utility here would fight it.
const sizes = {
  sm: "h-6 px-2 gap-1.5",
  md: "h-8 px-3 gap-2",
  lg: "h-10 px-4 gap-2",
} as const;

export function Button({
  variant = "primary",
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
        "label inline-flex cursor-pointer items-center justify-center select-none disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

/** Input — a ruled field. The underline carries the rule, not a box. */
export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "num h-9 w-full border border-rule-strong bg-well px-2.5 text-[13px] text-ink",
        "placeholder:text-ink-faint focus:border-signal/70",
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
          "num h-9 w-full appearance-none border border-rule-strong bg-well pr-8 pl-2.5 text-[13px] text-ink",
          "focus:border-signal/70 [&>option]:bg-panel-2",
          className,
        )}
        {...props}
      />
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-ink-mute"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        <path d="M4 6.5l4 4 4-4" strokeLinecap="square" />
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
  const className = "label mb-1.5 flex items-baseline justify-between gap-2";
  const content = (
    <>
      <span>{children}</span>
      {hint ? <span className="tracking-normal text-ink-faint normal-case">{hint}</span> : null}
    </>
  );
  // A <label> without a control is a dangling association; group headings
  // (e.g. “Quote lanes”, which names a role=group) render as plain text.
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {content}
    </label>
  ) : (
    <span className={className}>{content}</span>
  );
}

/**
 * Segmented — a lane/option picker rendered as one ruled strip, the way a
 * physical instrument presents mutually-exclusive switches. Not a row of
 * floating chips.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  ariaLabel,
}: {
  value: T[];
  options: { id: T; label: string; tone?: "signal" | "route" }[];
  onChange: (next: T[]) => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
  const toggle = (id: T) => {
    const on = value.includes(id);
    const next = on ? value.filter((v) => v !== id) : [...value, id];
    if (next.length === 0) return;
    onChange(next);
  };
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex divide-x divide-rule-strong border border-rule-strong">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => toggle(o.id)}
            className={cn(
              "label flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] transition-colors disabled:opacity-40",
              on
                ? o.tone === "route"
                  ? "bg-route/10 text-route"
                  : "bg-signal/10 text-signal-bright"
                : "text-ink-faint hover:text-ink-dim",
            )}
          >
            <span className={cn("size-1.5", on ? (o.tone === "route" ? "bg-route" : "bg-signal") : "bg-ink-faint/50")} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
