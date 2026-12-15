"use client";

import { useId, useState } from "react";
import type { Engine, Scenario } from "@/lib/types";
import { DEBT_ASSETS } from "@/lib/addr";
import { defaultLadder } from "@/lib/calc/capacity";
import { parseLadderInput, parseUsdAmount } from "@/lib/calc/ladder-input";
import { orderEngines } from "@/lib/scenario";
import { SCENARIO_PRESETS } from "@/lib/samples";
import { formatUsd } from "@/lib/calc/amount";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, FieldLabel, Input } from "@/components/ui/field";
import { ChevronDownIcon, SoundIcon } from "@/components/ui/icons";
import { Kbd, Spinner } from "@/components/ui/notice";
import { axisUsd } from "@/components/depth/depth-profile";
import { cn } from "@/lib/cn";

/**
 * The question, as a sentence the reader edits in place:
 *
 *   Can [$50,000] of JUP be sold into [USDC] for at most [5%] in execution cost?
 *
 * Three numbers decide the reading; everything else (the sizes to sound, the
 * lanes, the slippage bound) sits behind one disclosure with a summary of
 * what it holds. Enter in any field commits it and runs.
 */
export function Question({
  scenario,
  symbol,
  totalReserveUsd,
  running,
  hasReading,
  stale,
  onChange,
  onRun,
}: {
  scenario: Scenario;
  symbol: string;
  totalReserveUsd: number | null;
  running: boolean;
  /** a reading (or partial soundings) is on the page */
  hasReading: boolean;
  /** the question changed since the reading on the page was taken */
  stale: boolean;
  onChange: (s: Scenario) => void;
  onRun: (next?: Scenario) => void;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const patch = (p: Partial<Scenario>) => onChange({ ...scenario, ...p });

  return (
    <section
      aria-labelledby={`${uid}-q`}
      // in print the masthead states the question; the form itself is for screens
      className={cn("rounded-xl border border-line bg-sheet", hasReading && "no-print")}
    >
      <form
        className="px-5 pt-5 pb-5 sm:px-7 sm:pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!running) onRun();
        }}
      >
        <h2 id={`${uid}-q`} className="text-sm font-medium text-ink-3">
          The question
        </h2>

        {/* ---- the sentence ------------------------------------------------ */}
        <p className="title-wide mt-3 text-xl leading-[1.9] font-semibold text-ink sm:text-2xl sm:leading-[1.85]">
          Can{" "}
          <InlineNumber
            label="Exposure to sell, in USD"
            value={scenario.exposureUsd}
            format={(n) => formatUsd(n, 0)}
            // whole dollars: the stored exposure is the one the sentence shows
            parse={(t) => {
              const n = parseUsdAmount(t);
              return n === null ? null : Math.round(n);
            }}
            min={1}
            max={1_000_000_000}
            disabled={running}
            onCommit={(n) => patch({ exposureUsd: n })}
            onSubmit={(n) => onRun({ ...scenario, exposureUsd: n })}
          />{" "}
          of {symbol} be sold into{" "}
          <span className="relative inline-flex align-baseline">
            <select
              aria-label="Asset the sale receives"
              name="debtMint"
              value={scenario.debtMint}
              disabled={running}
              onChange={(e) => patch({ debtMint: e.target.value })}
              className={cn(INLINE_FIELD, "cursor-pointer appearance-none pr-8")}
            >
              {DEBT_ASSETS.map((a) => (
                <option key={a.mint} value={a.mint} disabled={a.mint === scenario.collateralMint}>
                  {a.label === "SOL (wrapped)" ? "SOL" : a.label}
                </option>
              ))}
            </select>
            <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-3" />
          </span>{" "}
          for at most{" "}
          <InlineNumber
            label="Execution cost limit, in percent"
            value={scenario.impactConstraintPct}
            format={(n) => `${n}%`}
            parse={(t) => {
              const n = Number(t.replace(/%/g, "").trim());
              return t.trim() && Number.isFinite(n) ? n : null;
            }}
            min={0.05}
            max={100}
            disabled={running}
            onCommit={(n) => patch({ impactConstraintPct: n })}
            onSubmit={(n) => onRun({ ...scenario, impactConstraintPct: n })}
          />{" "}
          in execution cost?
        </p>

        {/* ---- presets -------------------------------------------------------- */}
        <div className="mt-5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          <span id={`${uid}-presets`} className="mr-1 block text-sm text-ink-3 max-sm:mb-2">
            Common setups
          </span>
          <div
            role="group"
            aria-labelledby={`${uid}-presets`}
            className="scroll-thin flex gap-2 max-sm:-mx-5 max-sm:overflow-x-auto max-sm:px-5 max-sm:pb-1 sm:contents"
          >
          {SCENARIO_PRESETS.map((p) => {
            const active = scenario.exposureUsd === p.exposureUsd && scenario.impactConstraintPct === p.impactConstraintPct;
            return (
              <button
                key={p.id}
                type="button"
                disabled={running}
                aria-pressed={active}
                onClick={() => patch({ exposureUsd: p.exposureUsd, impactConstraintPct: p.impactConstraintPct })}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors duration-150 disabled:opacity-45",
                  active
                    ? "border-sea bg-sea-wash text-sea-ink"
                    : "border-line-2 text-ink-2 hover:border-ink-4 hover:text-ink",
                )}
              >
                <span className="font-medium">{p.label}</span>
                <span className={cn("tnum", active ? "text-sea-ink" : "text-ink-3")}>{p.note}</span>
              </button>
            );
          })}
          </div>
        </div>

        {/* ---- the rest of the method, folded ---------------------------------- */}
        <div className="mt-5 border-t border-line pt-4">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${uid}-settings`}
            onClick={() => setOpen((v) => !v)}
            className="group flex w-full items-start gap-3 rounded-md py-1 text-left sm:items-center"
          >
            <ChevronDownIcon
              className={cn(
                "mt-0.5 shrink-0 text-ink-3 transition-transform duration-200 sm:mt-0",
                open ? "rotate-0" : "-rotate-90",
              )}
            />
            {/* On a phone the summary takes its own line rather than being cut to "8 sizes, $1…". */}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
              <span className="shrink-0 text-sm font-medium text-ink group-hover:text-sea-ink">
                Sizes, lanes and slippage
              </span>
              <span className="min-w-0 text-sm text-ink-3 sm:truncate">{settingsSummary(scenario)}</span>
            </span>
          </button>
          {open ? (
            <div id={`${uid}-settings`} className="mt-4 grid gap-6 pb-1 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <LadderField
                scenario={scenario}
                disabled={running}
                totalReserveUsd={totalReserveUsd}
                onChange={(ladderUsd) => patch({ ladderUsd })}
              />
              <SlippageField
                value={scenario.slippageBps}
                disabled={running}
                onCommit={(slippageBps) => patch({ slippageBps })}
              />
              <LanesField
                value={scenario.engines}
                disabled={running}
                onChange={(engines) => patch({ engines })}
              />
            </div>
          ) : null}
        </div>

        {/* ---- run ----------------------------------------------------------- */}
        {/* While a run is on, its progress and its one Stop live in the run
            bar pinned above the reading; the button holds its place here. */}
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button type="submit" variant="primary" size="lg" disabled={running} data-run-button="">
            {running ? <Spinner label={null} className="size-[18px]" /> : <SoundIcon />}
            {running ? "Sounding…" : hasReading && !stale ? "Run again" : stale ? "Run with these settings" : "Run preflight"}
          </Button>
          <p className="text-sm text-ink-3">
            {stale && !running ? (
              <span className="text-caution">The reading below answers your previous question.</span>
            ) : (
              <>
                Quotes are requested, never executed. Press <Kbd>Enter</Kbd> in a field to run.
              </>
            )}
          </p>
        </div>
      </form>
    </section>
  );
}

const INLINE_FIELD = cn(
  "h-[1.7em] rounded-md border border-edge bg-sheet-2 px-2 text-sea-ink tnum",
  "transition-[border-color,background-color] duration-150 hover:border-ink-3 focus:border-sea focus:bg-sheet",
  "focus-visible:outline-offset-1 disabled:opacity-55",
);

/**
 * A number edited inside the sentence. Holds a text draft and commits on
 * blur or Enter, so typing "0.5" or clearing the field is never fought by
 * reformatting mid-keystroke; Escape puts the committed value back. External
 * changes (presets, a shared reading) sync in while the field is not focused.
 */
function InlineNumber({
  label,
  value,
  format,
  parse,
  min,
  max,
  disabled,
  onCommit,
  onSubmit,
}: {
  label: string;
  value: number;
  format: (n: number) => string;
  parse: (text: string) => number | null;
  min: number;
  max: number;
  disabled: boolean;
  onCommit: (n: number) => void;
  onSubmit: (n: number) => void;
}) {
  const [text, setText] = useState(() => format(value));
  const [focused, setFocused] = useState(false);
  const [prev, setPrev] = useState(value);
  if (!focused && value !== prev) {
    setPrev(value);
    setText(format(value));
  }

  const commit = (): number => {
    const n = parse(text);
    if (n === null) {
      setText(format(value));
      return value;
    }
    const clamped = Math.min(max, Math.max(min, n));
    if (clamped !== value) onCommit(clamped);
    setPrev(clamped);
    setText(format(clamped));
    return clamped;
  };

  return (
    <input
      aria-label={label}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      value={text}
      disabled={disabled}
      size={Math.max(3, text.length)}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onSubmit(commit());
        } else if (e.key === "Escape") {
          // put back the committed value and stay in the field: blurring
          // here would commit the draft it was meant to discard
          e.preventDefault();
          setText(format(value));
          e.currentTarget.select();
        }
      }}
      className={cn(INLINE_FIELD, "box-content w-auto text-center")}
    />
  );
}

function LadderField({
  scenario,
  disabled,
  totalReserveUsd,
  onChange,
}: {
  scenario: Scenario;
  disabled: boolean;
  totalReserveUsd: number | null;
  onChange: (sizes: number[]) => void;
}) {
  const id = useId();
  const joined = scenario.ladderUsd.join(", ");
  const [draft, setDraft] = useState(joined);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [prev, setPrev] = useState(joined);
  if (!focused && joined !== prev) {
    setPrev(joined);
    setDraft(joined);
    setError(null);
  }

  const commit = () => {
    const { sizes, error: err } = parseLadderInput(draft);
    if (err || !sizes) {
      setError(err ?? "That list of sizes couldn’t be read.");
      return;
    }
    setError(null);
    onChange(sizes);
    setDraft(sizes.join(", "));
  };

  return (
    <div className="sm:row-span-2">
      <FieldLabel htmlFor={id} hint="USD, up to 12">
        Sale sizes to sound
      </FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          name="ladderUsd"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setDraft(joined);
              setError(null);
            }
          }}
          className="tnum"
        />
        <Button disabled={disabled} onClick={() => onChange(defaultLadder(totalReserveUsd))}>
          Fit to liquidity
        </Button>
      </div>
      {error ? (
        <FieldError id={`${id}-help`}>{error}</FieldError>
      ) : (
        <FieldHint id={`${id}-help`}>
          {totalReserveUsd !== null
            ? `Fitting sizes to the ${formatUsd(totalReserveUsd, 0)} of pool reserves observed. Sizes like 25k work too.`
            : "Quoted smallest to largest. Failed sizes stay visible. Sizes like 25k work too."}
        </FieldHint>
      )}
    </div>
  );
}

function SlippageField({
  value,
  disabled,
  onCommit,
}: {
  value: number;
  disabled: boolean;
  onCommit: (n: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const [prev, setPrev] = useState(value);
  if (!focused && value !== prev) {
    setPrev(value);
    setText(String(value));
  }
  const commit = () => {
    const n = Math.round(Number(text));
    if (!text.trim() || !Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    const clamped = Math.min(1000, Math.max(1, n));
    setPrev(clamped);
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <div>
      <FieldLabel htmlFor={id} hint="basis points">
        Slippage bound
      </FieldLabel>
      <Input
        id={id}
        name="slippageBps"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            setText(String(value));
          }
        }}
        className="tnum"
      />
      <FieldHint id={`${id}-hint`}>Sets each quote’s worst-case output. {value / 100}% now.</FieldHint>
    </div>
  );
}

const LANES: { id: Engine; title: string; body: string }[] = [
  { id: "onchain-dex", title: "Onchain DEX", body: "Pool liquidity only, routed by Jupiter." },
  {
    id: "aggregated-rfq",
    title: "Aggregated, with RFQ",
    body: "Adds market-maker inventory. Drawn as its own line, never merged.",
  },
];

function LanesField({
  value,
  disabled,
  onChange,
}: {
  value: Engine[];
  disabled: boolean;
  onChange: (next: Engine[]) => void;
}) {
  return (
    <fieldset className="sm:col-start-1">
      <legend className="mb-1.5 text-sm font-medium text-ink-2">Quote lanes</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {LANES.map((lane) => {
          const checked = value.includes(lane.id);
          const last = checked && value.length === 1;
          return (
            <label
              key={lane.id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-md border px-3.5 py-3 transition-colors duration-150",
                checked ? "border-sea bg-sea-wash/60" : "border-line-2 hover:border-ink-4",
                (disabled || last) && "cursor-default",
              )}
              title={last ? "At least one lane is needed" : undefined}
            >
              <input
                type="checkbox"
                name="engines"
                value={lane.id}
                checked={checked}
                disabled={disabled || last}
                onChange={() =>
                  onChange(orderEngines(checked ? value.filter((e) => e !== lane.id) : [...value, lane.id]))
                }
                className="mt-0.5 size-4 shrink-0 accent-[var(--sea)]"
              />
              <span>
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  {lane.id === "aggregated-rfq" ? (
                    <span aria-hidden="true" className="size-2 rotate-45 bg-rfq" />
                  ) : (
                    <span aria-hidden="true" className="size-2 rounded-full bg-ink" />
                  )}
                  {lane.title}
                </span>
                <span className="mt-0.5 block text-xs text-ink-3">{lane.body}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function settingsSummary(s: Scenario): string {
  const sizes = [...s.ladderUsd].sort((a, b) => a - b);
  const range =
    sizes.length > 1
      ? `${sizes.length} sizes, ${axisUsd(sizes[0])} to ${axisUsd(sizes[sizes.length - 1])}`
      : sizes.length
        ? `1 size, ${axisUsd(sizes[0])}`
        : "No sizes";
  const lanes = s.engines.length === 2 ? "both lanes" : s.engines[0] === "aggregated-rfq" ? "aggregated lane" : "onchain DEX";
  return `${range}, ${lanes}, ${s.slippageBps / 100}% slippage`;
}
