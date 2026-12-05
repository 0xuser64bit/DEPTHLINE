import { cn } from "@/lib/cn";
import type { Provenance, Severity } from "@/lib/types";

/**
 * Provenance — first-class evidence. Every number in DEPTHLINE traces to a
 * source; these marks make that traceable at a glance and legible on hover.
 * Colours encode the *source class*, never a judgement: onchain is factual
 * (green-lit), providers are neutral-cool, the user's own assumption is ink,
 * and absence is explicit (never silently omitted).
 */
const PROV_LABEL: Record<Provenance["kind"], string> = {
  onchain: "chain",
  coingecko: "coingecko",
  jupiter: "jupiter",
  derived: "derived",
  user: "assumption",
  unavailable: "absent",
};

const PROV_TONE: Record<Provenance["kind"], string> = {
  onchain: "border-pass-dim text-pass/90",
  coingecko: "border-route-dim text-route/90",
  jupiter: "border-signal-dim text-signal/90",
  derived: "border-rule-strong text-ink-mute",
  user: "border-rule-strong text-ink-mute",
  unavailable: "border-fail-dim text-fail/80",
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
      ? `absent — ${provenance.reason}`
      : provenance.kind === "derived"
        ? `computed here — ${provenance.spec}`
        : provenance.kind === "onchain"
          ? `read onchain via ${provenance.source} at ${new Date(provenance.retrievedAt).toLocaleTimeString()}`
          : provenance.kind === "coingecko" || provenance.kind === "jupiter"
            ? `${provenance.kind} ${provenance.endpoint} (${provenance.plan}) at ${new Date(provenance.retrievedAt).toLocaleTimeString()}`
            : "user-configured assumption";
  return (
    <span
      title={title}
      className={cn(
        "label inline-flex shrink-0 items-center border px-1 py-px text-[9px] tracking-[0.07em]",
        PROV_TONE[provenance.kind],
        className,
      )}
    >
      {label}
    </span>
  );
}

const SEV_TONE: Record<Severity, { cls: string; mark: string }> = {
  info: { cls: "text-ink-dim border-rule-strong", mark: "bg-ink-faint" },
  caution: { cls: "text-signal border-signal-dim", mark: "bg-signal" },
  flag: { cls: "text-fail border-fail-dim", mark: "bg-fail" },
};

const SEV_LABEL: Record<Severity, string> = {
  info: "observed",
  caution: "caution",
  flag: "flag",
};

export function SeverityPill({ severity, children }: { severity: Severity; children?: React.ReactNode }) {
  const t = SEV_TONE[severity];
  return (
    <span className={cn("label inline-flex items-center gap-1.5 border px-1.5 py-0.5 text-[9.5px]", t.cls)}>
      <span className={cn("size-1.5", t.mark)} />
      {children ?? SEV_LABEL[severity]}
    </span>
  );
}

const TONE_BG: Record<string, string> = {
  neutral: "bg-panel-3 border-rule-strong text-ink-dim",
  signal: "bg-signal/8 border-signal-dim text-signal-bright",
  pass: "bg-pass/8 border-pass-dim text-pass",
  fail: "bg-fail/8 border-fail-dim text-fail",
  route: "bg-route/8 border-route-dim text-route",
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
        "num inline-flex items-center gap-1 border px-1.5 py-px text-[10.5px]",
        TONE_BG[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
