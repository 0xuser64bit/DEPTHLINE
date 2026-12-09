"use client";

import { memo, useState } from "react";
import { Input, Label, Segmented, Select } from "@/components/ui/controls";
import type { Engine, Scenario } from "@/lib/types";
import { defaultLadder } from "@/lib/calc/capacity";
import { parseLadderInput } from "@/lib/calc/ladder-input";
import { DEBT_ASSETS } from "@/lib/addr";
import { SCENARIO_PRESETS } from "@/lib/samples";

const ENGINE_LABEL: Record<Engine, { label: string; tone: "signal" | "route" }> = {
  "onchain-dex": { label: "onchain DEX", tone: "signal" },
  "aggregated-rfq": { label: "aggregated / RFQ", tone: "route" },
};

/**
 * Number input with a local text draft. Commits on blur/Enter only, so
 * clearing the field or typing "0.5" is never fought by controlled-value
 * reformatting mid-keystroke. External changes (auto-fit, shared report load)
 * sync in while the field is not focused.
 */
function DraftNumberInput({
  id,
  name,
  value,
  min,
  max,
  step,
  integer = false,
  disabled,
  onCommit,
}: {
  id: string;
  name: string;
  value: number;
  min: number;
  max: number;
  step?: string;
  integer?: boolean;
  disabled: boolean;
  onCommit: (n: number) => void;
}) {
  const [text, setText] = useState(() => String(value));
  const [focused, setFocused] = useState(false);
  const [prevValue, setPrevValue] = useState(value);
  if (!focused && value !== prevValue) {
    setPrevValue(value);
    setText(String(value));
  }

  const commit = () => {
    const n = Number(text);
    if (text.trim() === "" || !Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, integer ? Math.round(n) : n));
    onCommit(clamped);
    setText(String(clamped));
  };

  return (
    <Input
      id={id}
      name={name}
      type="number"
      inputMode="decimal"
      autoComplete="off"
      step={step}
      min={min}
      max={max}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function ScenarioFormImpl({
  scenario,
  onChange,
  disabled,
  totalReserveUsd,
}: {
  scenario: Scenario;
  onChange: (s: Scenario) => void;
  disabled: boolean;
  totalReserveUsd: number | null;
}) {
  const patch = (p: Partial<Scenario>) => onChange({ ...scenario, ...p });

  const [ladderDraft, setLadderDraft] = useState(() => scenario.ladderUsd.join(", "));
  const [ladderError, setLadderError] = useState<string | null>(null);
  const [ladderFocused, setLadderFocused] = useState(false);
  const ladderJoined = scenario.ladderUsd.join(", ");
  const [prevLadderJoined, setPrevLadderJoined] = useState(ladderJoined);
  if (!ladderFocused && ladderJoined !== prevLadderJoined) {
    setPrevLadderJoined(ladderJoined);
    setLadderDraft(ladderJoined);
    setLadderError(null);
  }

  const commitLadder = () => {
    const { sizes, error } = parseLadderInput(ladderDraft);
    if (error || !sizes) {
      setLadderError(error ?? "invalid ladder");
      return;
    }
    setLadderError(null);
    patch({ ladderUsd: sizes });
    setLadderDraft(sizes.join(", "));
  };

  const resetLadder = () => {
    patch({ ladderUsd: defaultLadder(totalReserveUsd) });
  };

  return (
    <div className="border border-rule">
      {/* presets — the constraints venues publish, as starting points */}
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2.5">
        <span className="label mr-1">Presets</span>
        {SCENARIO_PRESETS.map((p) => {
          const active = scenario.exposureUsd === p.exposureUsd && scenario.impactConstraintPct === p.impactConstraintPct;
          return (
            <button
              key={p.id}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              title={p.note}
              onClick={() => patch({ exposureUsd: p.exposureUsd, impactConstraintPct: p.impactConstraintPct })}
              className={`label border px-2 py-1 transition-colors duration-150 disabled:opacity-40 ${
                active
                  ? "border-signal/50 bg-signal/10 text-signal-bright"
                  : "border-rule-strong text-ink-mute hover:border-signal/40 hover:text-ink-dim"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* decision fields — the scenario you are testing */}
      <div className="grid gap-px bg-rule sm:grid-cols-2 lg:grid-cols-4">
        <Cell label="Exposure" htmlFor="scenario-exposure" hint="USD" note="Value that may need to be sold in one liquidation">
          <DraftNumberInput
            id="scenario-exposure"
            name="exposureUsd"
            value={scenario.exposureUsd}
            min={1}
            max={1_000_000_000}
            disabled={disabled}
            onCommit={(n) => patch({ exposureUsd: n })}
          />
        </Cell>
        <Cell label="Cost constraint" htmlFor="scenario-impact" hint="%" note="Maximum execution cost you’ll accept at liquidation">
          <DraftNumberInput
            id="scenario-impact"
            name="impactConstraintPct"
            value={scenario.impactConstraintPct}
            min={0.05}
            max={100}
            step="0.5"
            disabled={disabled}
            onCommit={(n) => patch({ impactConstraintPct: n })}
          />
        </Cell>
        <Cell label="Quote slippage" htmlFor="scenario-slippage" hint="bps" note="Worst-case bound applied to each quote">
          <DraftNumberInput
            id="scenario-slippage"
            name="slippageBps"
            value={scenario.slippageBps}
            min={1}
            max={1000}
            integer
            disabled={disabled}
            onCommit={(n) => patch({ slippageBps: n })}
          />
        </Cell>
        <Cell label="Debt asset" htmlFor="scenario-debt" hint="output of the sale" note="You’re selling into this — priced live, never assumed $1">
          <DebtSelect value={scenario.debtMint} disabled={disabled} onChange={(v) => patch({ debtMint: v })} />
        </Cell>
      </div>

      {/* ladder + lanes */}
      <div className="grid gap-px border-t border-rule bg-rule lg:grid-cols-[1.4fr_1fr]">
        <div className="bg-canvas p-4">
          <Label htmlFor="scenario-ladder" hint="comma-separated USD sizes · max 12">
            Quote ladder
          </Label>
          <div className="flex gap-2">
            <Input
              id="scenario-ladder"
              name="ladderUsd"
              autoComplete="off"
              spellCheck={false}
              value={ladderDraft}
              disabled={disabled}
              aria-invalid={ladderError ? true : undefined}
              aria-describedby={ladderError ? "scenario-ladder-error" : "scenario-ladder-hint"}
              onChange={(e) => {
                setLadderDraft(e.target.value);
                if (ladderError) setLadderError(null);
              }}
              onFocus={() => setLadderFocused(true)}
              onBlur={() => {
                setLadderFocused(false);
                commitLadder();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              className="flex-1"
            />
            <button
              type="button"
              onClick={resetLadder}
              disabled={disabled}
              className="label shrink-0 border border-rule-strong px-3 transition-colors duration-150 hover:border-signal/50 hover:text-signal disabled:opacity-40"
            >
              fit to liquidity
            </button>
          </div>
          {ladderError ? (
            <p id="scenario-ladder-error" role="alert" className="mt-1.5 text-[11px] text-fail">
              {ladderError} — press Enter or Tab to fix
            </p>
          ) : (
            <p id="scenario-ladder-hint" className="mt-1.5 text-[10.5px] leading-relaxed text-ink-mute">
              {totalReserveUsd !== null
                ? `Fitted to observed reserves: $${Math.round(totalReserveUsd).toLocaleString()} across deduped pools.`
                : "Quoted smallest to largest. Failures stay visible."}
            </p>
          )}
        </div>

        <div className="bg-canvas p-4">
          <Label>Quote lanes</Label>
          <Segmented<Engine>
            ariaLabel="quote lanes"
            value={scenario.engines}
            disabled={disabled}
            onChange={(next) => patch({ engines: next })}
            options={[
              { id: "onchain-dex", label: ENGINE_LABEL["onchain-dex"].label, tone: "signal" },
              { id: "aggregated-rfq", label: ENGINE_LABEL["aggregated-rfq"].label, tone: "route" },
            ]}
          />
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-mute">
            Lanes are reported separately. RFQ is market-maker inventory — not pool liquidity.
          </p>
        </div>
      </div>
    </div>
  );
}

export const ScenarioForm = memo(ScenarioFormImpl);

function Cell({
  label,
  htmlFor,
  hint,
  note,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-canvas p-4">
      <Label htmlFor={htmlFor} hint={hint}>
        {label}
      </Label>
      {children}
      <p className="mt-1.5 text-[10.5px] leading-snug text-ink-mute">{note}</p>
    </div>
  );
}

function DebtSelect({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <Select id="scenario-debt" name="debtMint" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {DEBT_ASSETS.map((a) => (
        <option key={a.mint} value={a.mint}>
          {a.label}
        </option>
      ))}
    </Select>
  );
}
