import { cn } from "@/lib/cn";
import type { Provenance } from "@/lib/types";
import { ProvenanceBadge } from "./badges";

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
    <div className="flex items-end justify-between gap-4 border-b border-ink-700 pb-3">
      <div>
        <h2 className="font-display text-[22px] leading-tight text-paper">
          {index ? <span className="mr-2 text-amber">{index}</span> : null}
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-xs text-paper-mute">{subtitle}</p> : null}
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}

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
  tone?: "pass" | "fail" | "amber" | "dim";
  title?: string;
  className?: string;
}) {
  const toneClass =
    tone === "pass" ? "text-pass" : tone === "fail" ? "text-fail" : tone === "amber" ? "text-amber-bright" : "text-paper";
  return (
    <div title={title} className={cn("panel-inset min-w-0 px-3 py-2.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-[10px] leading-[1.25] font-medium tracking-[0.08em] break-words text-paper-mute uppercase">
          {label}
        </span>
        {provenance ? <ProvenanceBadge provenance={provenance} /> : null}
      </div>
      <div className={cn("num mt-1 truncate text-[15px] font-medium", toneClass)}>
        {value}
        {unit ? <span className="ml-1 text-[11px] font-normal text-paper-mute">{unit}</span> : null}
      </div>
    </div>
  );
}

export function VerdictPill({ verdict }: { verdict: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    capacity_sufficient: { label: "capacity observed — meets exposure", cls: "border-pass/40 bg-pass/10 text-pass" },
    capacity_partial: { label: "partial capacity — uncovered remainder", cls: "border-amber/40 bg-amber/10 text-amber-bright" },
    capacity_insufficient: { label: "insufficient observed capacity", cls: "border-fail/40 bg-fail/10 text-fail" },
    capacity_unknown: { label: "capacity beyond tested range", cls: "border-pass/40 bg-pass/10 text-pass" },
    no_executable_route: { label: "no executable route observed", cls: "border-fail/40 bg-fail/10 text-fail" },
    insufficient_data: { label: "insufficient data", cls: "border-ink-500 bg-ink-800 text-paper-dim" },
  };
  const v = map[verdict] ?? { label: verdict, cls: "border-ink-500 bg-ink-800 text-paper-dim" };
  return (
    <span className={cn("inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium", v.cls)}>
      {v.label}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="loading"
      className={cn(
        "inline-block size-3.5 animate-spin rounded-full border-[1.5px] border-amber/30 border-t-amber motion-reduce:animate-none",
        className,
      )}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-ink-700/50", className)} />;
}

export function ErrorNote({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="rounded-md border border-fail-dim bg-fail/5 px-3 py-2.5 text-sm">
      <div className="font-medium text-fail">{title}</div>
      {detail ? <div className="mt-0.5 text-xs text-paper-dim">{detail}</div> : null}
    </div>
  );
}
