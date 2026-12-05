import { cn } from "@/lib/cn";

/**
 * Frame — the structural primitive. DEPTHLINE is built from ruled boxes and
 * hairline rules, never floating cards: an instrument has edges. A frame can
 * sit flat on the canvas (`panel`) or be nested as a `well`/`inset`.
 *
 * `ticked` adds two corner registration marks, reserved for the primary
 * (hero / signature) frame so they stay meaningful.
 */
export function Frame({
  as: Tag = "div",
  className,
  nested = false,
  ticked = false,
  children,
  ...props
}: {
  as?: React.ElementType;
  className?: string;
  nested?: boolean;
  ticked?: boolean;
  children?: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      className={cn(
        "relative border border-rule",
        nested ? "bg-panel-2" : "bg-panel",
        ticked && "ticked",
        className,
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}

/**
 * Field — a labelled readout row on the instrumentation sheets. Rules, not
 * boxes: `rule` draws the hairline beneath; `cols` controls the label/value
 * split. Values are mono and always right-aligned so columns scan cleanly.
 */
export function Field({
  label,
  value,
  provenance,
  rule = true,
  valueClass,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  provenance?: React.ReactNode;
  rule?: boolean;
  valueClass?: string;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-1.5", rule && "rule-x")}>
      <span className="label flex min-w-0 items-center gap-1.5">
        <span className="truncate">{label}</span>
        {provenance}
      </span>
      <span className={cn("num shrink-0 text-right text-ink", valueClass)}>{value}</span>
    </div>
  );
}
