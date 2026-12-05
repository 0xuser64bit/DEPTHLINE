import { cn } from "@/lib/cn";
import type { Provenance, Severity } from "@/lib/types";

/** Honest provenance badge — every displayed number carries one. */
const PROV_LABEL: Record<Provenance["kind"], string> = {
  onchain: "onchain",
  coingecko: "coingecko",
  jupiter: "jupiter",
  derived: "derived",
  user: "your input",
  unavailable: "unavailable",
};

const PROV_TONE: Record<Provenance["kind"], string> = {
  onchain: "border-pass-dim/60 text-pass/90",
  coingecko: "border-route-dim text-route/90",
  jupiter: "border-amber-dim text-amber",
  derived: "border-ink-500 text-paper-dim",
  user: "border-ink-500 text-paper-dim",
  unavailable: "border-fail-dim text-fail/90",
};

export function ProvenanceBadge({
  provenance,
  className,
}: {
  provenance: Provenance;
  className?: string;
}) {
  const label = PROV_LABEL[provenance.kind];
  const title =
    provenance.kind === "unavailable"
      ? `unavailable: ${provenance.reason}`
      : provenance.kind === "derived"
        ? `computed here — spec: ${provenance.spec}`
        : provenance.kind === "onchain" || provenance.kind === "coingecko" || provenance.kind === "jupiter"
          ? `${provenance.kind} — retrieved ${new Date(provenance.retrievedAt).toLocaleTimeString()}`
          : "user-configured assumption";
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center rounded border px-1 py-px text-[9.5px] tracking-[0.06em] uppercase",
        PROV_TONE[provenance.kind],
        className,
      )}
    >
      {label}
    </span>
  );
}

const SEV_TONE: Record<Severity, string> = {
  info: "text-paper-dim border-ink-600",
  caution: "text-amber border-amber-dim",
  flag: "text-fail border-fail-dim",
};

export function SeverityPill({ severity, children }: { severity: Severity; children: React.ReactNode }) {
  return (
    <span className={cn("rounded border px-1.5 py-px text-[10px] tracking-[0.08em] uppercase", SEV_TONE[severity])}>
      {children}
    </span>
  );
}

const TONE_BG: Record<string, string> = {
  neutral: "bg-ink-800 border-ink-600 text-paper-dim",
  amber: "bg-amber/10 border-amber/40 text-amber-bright",
  pass: "bg-pass/10 border-pass/40 text-pass",
  fail: "bg-fail/10 border-fail/40 text-fail",
  route: "bg-route/10 border-route/40 text-route",
};

export function Badge({
  tone = "neutral",
  className,
  children,
  title,
}: {
  tone?: keyof typeof TONE_BG;
  className?: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "num inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10.5px]",
        TONE_BG[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
