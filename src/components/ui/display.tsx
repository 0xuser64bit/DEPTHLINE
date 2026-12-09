import { cn } from "@/lib/cn";
import type { Provenance } from "@/lib/types";
import { ProvenanceBadge } from "./badges";

/**
 * SectionHeader — a station marker on the process spine. The number is the
 * station index (01…06), the title names the stage in the station register,
 * and the subtitle states what the stage decides. Ruled, left-aligned, no
 * ornament. The same marker device runs across landing, workbench, and
 * method — the product's connective tissue.
 */
export function SectionHeader({
  index,
  title,
  subtitle,
  right,
}: {
  index?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-rule-strong pb-3">
      <div className="flex min-w-0 items-baseline gap-3">
        {index ? (
          <span aria-hidden="true" className="num text-[13px] font-medium text-signal">
            {index}
          </span>
        ) : null}
        <div className="min-w-0">
          <h2 className="text-[17px] leading-tight font-semibold tracking-tight text-ink">{title}</h2>
          {subtitle ? (
            <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-mute">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}

/**
 * Stat — a single measured readout. The value is the loud element; the label is
 * a quiet field name above it. Provenance rides with the label, never the
 * value, so the number reads first.
 */
export function Stat({
  label,
  value,
  unit,
  provenance,
  tone,
  title,
  className,
}: {
  label: string;
  value: string;
  unit?: string;
  provenance?: Provenance;
  tone?: "pass" | "fail" | "signal" | "dim";
  title?: string;
  className?: string;
}) {
  const toneClass =
    tone === "pass"
      ? "text-pass"
      : tone === "fail"
        ? "text-fail"
        : tone === "signal"
          ? "text-signal-bright"
          : tone === "dim"
            ? "text-ink-dim"
            : "text-ink";
  return (
    <div title={title} className={cn("min-w-0 border-l border-rule pl-2.5", className)}>
      <div className="flex items-center justify-between gap-1.5">
        <span className="label min-w-0 truncate">{label}</span>
        {provenance ? <ProvenanceBadge provenance={provenance} /> : null}
      </div>
      <div className={cn("num mt-1 truncate text-[15px] font-medium", toneClass)}>
        {value}
        {unit ? <span className="ml-1 text-[10.5px] font-normal text-ink-mute">{unit}</span> : null}
      </div>
    </div>
  );
}

/**
 * Verdict — the assessment's headline reading, in the register it deserves.
 * Ruled and coloured by severity; the canonical sentence lives in the report
 * body, this is the stamp.
 */
const VERDICT: Record<string, { label: string; tone: "pass" | "signal" | "fail" | "neutral" }> = {
  capacity_sufficient: { label: "Covered", tone: "pass" },
  capacity_partial: { label: "Partial", tone: "signal" },
  // Reached only when the largest tested size passed but is below exposure:
  // capacity is at least that size, coverage is unproven.
  capacity_unknown: { label: "Untested beyond", tone: "signal" },
  capacity_insufficient: { label: "Not covered", tone: "fail" },
  no_executable_route: { label: "No route", tone: "fail" },
  insufficient_data: { label: "Insufficient data", tone: "neutral" },
};

export function verdictTone(verdict: string): "pass" | "signal" | "fail" | "neutral" {
  return (VERDICT[verdict] ?? { tone: "neutral" as const }).tone;
}

export function verdictLabel(verdict: string): string {
  return (VERDICT[verdict] ?? { label: verdict }).label;
}

export function VerdictPill({ verdict, size = "md" }: { verdict: string; size?: "sm" | "md" }) {
  const v = VERDICT[verdict] ?? { label: verdict, tone: "neutral" as const };
  const toneCls = {
    pass: "border-pass-dim bg-pass/8 text-pass",
    signal: "border-signal-dim bg-signal/8 text-signal-bright",
    fail: "border-fail-dim bg-fail/8 text-fail",
    neutral: "border-rule-strong bg-panel-3 text-ink-dim",
  }[v.tone];
  return (
    <span
      className={cn(
        "label inline-flex items-center gap-1.5 border",
        toneCls,
        size === "sm" ? "px-1.5 py-0.5 text-[9.5px]" : "px-2 py-1 text-[10.5px]",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          v.tone === "pass"
            ? "bg-pass"
            : v.tone === "signal"
              ? "bg-signal"
              : v.tone === "fail"
                ? "bg-fail"
                : "bg-ink-faint",
        )}
      />
      {v.label}
    </span>
  );
}

/**
 * Spinner — a quarter-arc sweep, the reading needle of a waiting instrument.
 */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn(
        "inline-block size-3.5 animate-spin rounded-full border-[1.5px] border-signal/25 border-t-signal motion-reduce:animate-none",
        className,
      )}
    />
  );
}

/**
 * ErrorNote — a failure reads as a ruled alert with a signal tick, not a soft
 * red pillow. Failures are honest and legible.
 */
export function ErrorNote({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="alert" className="border border-fail-dim bg-fail/6">
      <div className="flex items-center gap-2 border-b border-fail-dim/60 px-3 py-1.5">
        <span aria-hidden="true" className="size-1.5 bg-fail" />
        <span className="text-[12.5px] font-medium text-fail">{title}</span>
      </div>
      {detail ? <p className="px-3 py-2 text-[11.5px] leading-relaxed text-ink-dim">{detail}</p> : null}
    </div>
  );
}
