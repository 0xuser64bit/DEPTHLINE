import { cn } from "@/lib/cn";
import type { Provenance, Severity } from "@/lib/types";

/**
 * Tags and marks. A tag states a categorical fact (a program, a lane, a
 * verdict). Tone is meaning: cover (green) and hazard (magenta) are reserved
 * for evidence; sea is selection; neutral is everything else.
 */
const TONE = {
  neutral: "bg-ink/[0.06] text-ink-2",
  sea: "bg-sea-wash text-sea-ink",
  cover: "bg-cover-wash text-cover",
  caution: "bg-caution-wash text-caution",
  hazard: "bg-hazard-wash text-hazard",
  rfq: "bg-rfq/12 text-rfq",
} as const;

export type Tone = keyof typeof TONE;

export function Tag({
  tone = "neutral",
  className,
  children,
  title,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const DOT = {
  neutral: "bg-ink-4",
  sea: "bg-sea",
  cover: "bg-cover",
  caution: "bg-caution",
  hazard: "bg-hazard",
  rfq: "bg-rfq",
} as const;

export function Dot({ tone = "neutral", className }: { tone?: Tone; className?: string }) {
  return <span aria-hidden="true" className={cn("inline-block size-1.5 shrink-0 rounded-full", DOT[tone], className)} />;
}

/* ---- provenance ----------------------------------------------------------
 * Every number traces to one source class. In the dossier provenance is
 * stated once per group; a SourceMark appears inline only where a value's
 * source differs from its neighbours (and on finding evidence). The glyph
 * shape carries the class without colour, so it survives greyscale print. */

export const SOURCE_LABEL: Record<Provenance["kind"], string> = {
  onchain: "Onchain",
  coingecko: "CoinGecko",
  jupiter: "Jupiter",
  derived: "Calculated",
  user: "Your input",
  unavailable: "Unavailable",
};

export function sourceDetail(p: Provenance): string {
  switch (p.kind) {
    case "unavailable":
      return `Unavailable — ${p.reason}`;
    case "derived":
      return `Calculated by Depthline: ${describeSpec(p.spec)}`;
    case "onchain":
      return `Read onchain via ${p.source === "helius" ? "Helius RPC" : "public RPC"} at ${clock(p.retrievedAt)}`;
    case "coingecko":
      return `CoinGecko ${p.endpoint} (${planLabel(p.plan)}) at ${clock(p.retrievedAt)}`;
    case "jupiter":
      return `Jupiter ${p.endpoint} (${p.plan === "free-key" ? "free key" : "keyless"}) at ${clock(p.retrievedAt)}`;
    case "user":
      return "A value you set. It travels with the report";
  }
}

/* A derived value cites the calculation spec it follows, as stored in the
   report ("CALCULATIONS.md §5 parkinson-volatility"). The reader sees it in
   the method page's terms; the stored spec is left as it is. */
const METHOD_SECTION: Record<string, string> = {
  "0": "normalization",
  "1": "normalization",
  "2": "reference pricing",
  "3": "quote semantics",
  "4": "capacity estimation",
  "5": "market structure",
  "9": "the assessment rules",
};
const SPEC_NAME: Record<string, string> = {
  "parkinson-volatility": "Parkinson volatility",
  "pool-set dedupe": "pools counted once",
};

export function describeSpec(spec: string): string {
  const m = spec.match(/^(?:docs\/)?CALCULATIONS\.md\s+§(\d+)\s*(.*)$/);
  if (!m) return spec;
  const section = METHOD_SECTION[m[1]] ?? `section ${m[1]}`;
  const rule = m[2].trim();
  const name = rule ? (SPEC_NAME[rule] ?? rule.replace(/-/g, " ")) : null;
  return name ? `${name}, under ${section} in the method` : `${section}, as set out in the method`;
}

export function planLabel(plan: "analyst" | "demo" | "keyless-mirror" | "public-v3"): string {
  return plan === "keyless-mirror" ? "keyless GeckoTerminal mirror" : plan === "public-v3" ? "public API" : `${plan} plan`;
}

function clock(ms: number): string {
  if (!ms) return "an unknown time";
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function SourceGlyph({ kind, className }: { kind: Provenance["kind"]; className?: string }) {
  const cls = cn("size-2 shrink-0", className);
  switch (kind) {
    case "onchain":
      return (
        <svg viewBox="0 0 8 8" className={cn(cls, "text-cover")} aria-hidden="true">
          <path d="M4 0.5 7.5 4 4 7.5 0.5 4Z" fill="currentColor" />
        </svg>
      );
    case "coingecko":
      return (
        <svg viewBox="0 0 8 8" className={cn(cls, "text-sea-ink")} aria-hidden="true">
          <circle cx="4" cy="4" r="3.25" fill="currentColor" />
        </svg>
      );
    case "jupiter":
      return (
        <svg viewBox="0 0 8 8" className={cn(cls, "text-sea-ink")} aria-hidden="true">
          <path d="M4 0.75 7.5 7.25H0.5Z" fill="currentColor" />
        </svg>
      );
    case "derived":
      return (
        <svg viewBox="0 0 8 8" className={cn(cls, "text-ink-3")} aria-hidden="true">
          <rect x="1" y="1" width="6" height="6" fill="currentColor" />
        </svg>
      );
    case "user":
      return (
        <svg viewBox="0 0 8 8" className={cn(cls, "text-ink-3")} aria-hidden="true">
          <circle cx="4" cy="4" r="2.75" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    case "unavailable":
      return (
        <svg viewBox="0 0 8 8" className={cn(cls, "text-hazard")} aria-hidden="true">
          <path d="M1.25 1.25 6.75 6.75M6.75 1.25 1.25 6.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
  }
}

/** Inline source mark: glyph + short label; the full detail is the title. */
export function SourceMark({
  provenance,
  className,
  compact = false,
}: {
  provenance: Provenance;
  className?: string;
  /** glyph only, for dense rows */
  compact?: boolean;
}) {
  const detail = sourceDetail(provenance);
  return (
    <span
      title={detail}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-2xs font-medium whitespace-nowrap text-ink-3",
        provenance.kind === "unavailable" && "text-hazard",
        className,
      )}
    >
      <SourceGlyph kind={provenance.kind} />
      {compact ? <span className="sr-only">Source: {detail}</span> : <span>{SOURCE_LABEL[provenance.kind]}</span>}
    </span>
  );
}

/* ---- severity --------------------------------------------------------- */
export const SEVERITY_LABEL: Record<Severity, string> = {
  flag: "Flag",
  caution: "Caution",
  info: "Observed",
};

export function SeverityGlyph({ severity, className }: { severity: Severity; className?: string }) {
  if (severity === "flag") {
    return (
      <svg viewBox="0 0 16 16" className={cn("size-4 shrink-0 text-hazard", className)} aria-hidden="true">
        <path d="M7.1 2.2 1.4 12.3A1.1 1.1 0 0 0 2.4 14h11.2a1.1 1.1 0 0 0 1-1.7L8.9 2.2a1 1 0 0 0-1.8 0Z" fill="currentColor" />
        <path d="M8 6v3.4M8 11.4v.1" stroke="var(--sheet)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (severity === "caution") {
    return (
      <svg viewBox="0 0 16 16" className={cn("size-4 shrink-0 text-caution", className)} aria-hidden="true">
        <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="currentColor" />
        <path d="M8 5.2v3.3M8 10.6v.1" stroke="var(--sheet)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className={cn("size-4 shrink-0 text-ink-4", className)} aria-hidden="true">
      <circle cx="8" cy="8" r="3" fill="currentColor" />
    </svg>
  );
}
