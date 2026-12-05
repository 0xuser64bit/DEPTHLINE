"use client";

import { memo, useState } from "react";
import { Input, Select, Label } from "@/components/ui/controls";
import type { Engine, Scenario } from "@/lib/types";
import { defaultLadder } from "@/lib/calc/capacity";
import { parseLadderInput } from "@/lib/calc/ladder-input";

const ENGINE_LABEL: Record<Engine, string> = {
  "onchain-dex": "Onchain DEX (Metis routing — pools only)",
  "aggregated-rfq": "Aggregated (may include RFQ market makers)",
};

/**
 * Number input with a local text draft. Commits on blur/Enter only, so
 * clearing the field or typing "0.5" is never fought by controlled-value
 * reformatting mid-keystroke (the previous pattern turned "" into 1 and
 * select-all+type into garbage). External changes (auto-fit, shared
 * report load) sync in while the field is not focused.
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
  // External value changes (auto-fit / shared report) sync into the draft
  // via render-adjustment while unfocused — never fight the typist.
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

  const toggleEngine = (e: Engine) => {
    const has = scenario.engines.includes(e);
    const next = has ? scenario.engines.filter((x) => x !== e) : [...scenario.engines, e];
    if (next.length === 0) return;
    patch({ engines: next });
  };

  // ladder free-text draft: parse on commit, never while typing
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
    <div className="panel px-5 py-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Label htmlFor="scenario-exposure" hint="USD">
            Exposure — required liquidation
          </Label>
          <DraftNumberInput
            id="scenario-exposure"
            name="exposureUsd"
            value={scenario.exposureUsd}
            min={1}
            max={1_000_000_000}
            disabled={disabled}
            onCommit={(n) => patch({ exposureUsd: n })}
          />
          <p className="mt-1 text-[10.5px] text-paper-mute">
            collateral value that may need to be sold at once
          </p>
        </div>
        <div>
          <Label htmlFor="scenario-impact" hint="%">
            Impact constraint
          </Label>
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
          <p className="mt-1 text-[10.5px] text-paper-mute">
            max total execution cost tolerated at liquidation
          </p>
        </div>
        <div>
          <Label htmlFor="scenario-slippage" hint="bps">
            Quote slippage
          </Label>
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
          <p className="mt-1 text-[10.5px] text-paper-mute">worst-case bound on the quote itself</p>
        </div>
        <div>
          <Label htmlFor="scenario-debt" hint="USDC default">
            Debt asset
          </Label>
          <Select
            id="scenario-debt"
            name="debtMint"
            value={scenario.debtMint}
            disabled={disabled}
            onChange={(e) => patch({ debtMint: e.target.value })}
          >
            <option value="EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v">USDC</option>
            <option value="Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB">USDT</option>
            <option value="So11111111111111111111111111111111111111112">SOL (wrapped)</option>
          </Select>
          <p className="mt-1 text-[10.5px] text-paper-mute">
            priced from the same source — never assumed $1
          </p>
        </div>
      </div>

      <div className="mt-5">
        <Label htmlFor="scenario-ladder" hint="comma-separated USD sizes, ≤12">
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
            onClick={resetLadder}
            disabled={disabled}
            className="shrink-0 rounded-md border border-ink-600 px-3 text-xs text-paper-dim hover:border-amber/50 hover:text-amber"
          >
            auto-fit to liquidity
          </button>
        </div>
        {ladderError ? (
          <p id="scenario-ladder-error" role="alert" className="mt-1 text-[11px] text-fail">
            {ladderError} — press Enter or tab out to re-check
          </p>
        ) : (
          <p id="scenario-ladder-hint" className="mt-1 text-[10.5px] text-paper-mute">
            {totalReserveUsd !== null
              ? `auto-fit caps the ladder relative to observed reserve liquidity (${Math.round(totalReserveUsd).toLocaleString()} USD, deduped pools)`
              : "sizes are quoted in ascending order; failures stay visible"}
          </p>
        )}
      </div>

      <div className="mt-5">
        <Label>Quote lanes</Label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="quote lanes">
          {(Object.keys(ENGINE_LABEL) as Engine[]).map((e) => {
            const active = scenario.engines.includes(e);
            return (
              <button
                key={e}
                disabled={disabled}
                onClick={() => toggleEngine(e)}
                aria-pressed={active}
                title={ENGINE_LABEL[e]}
                className={`num rounded-md border px-2.5 py-1.5 text-[11px] transition-colors disabled:opacity-50 ${
                  active
                    ? e === "onchain-dex"
                      ? "border-amber/50 bg-amber/10 text-amber-bright"
                      : "border-route/50 bg-route/10 text-route"
                    : "border-ink-600 text-paper-mute hover:text-paper-dim"
                }`}
              >
                {e === "onchain-dex" ? "◆ onchain DEX" : "◇ aggregated / RFQ"}
                {!active ? " (off)" : ""}
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[10.5px] text-paper-mute">
          lanes are always reported separately — an RFQ quote is market-maker inventory, not pool
          liquidity
        </p>
      </div>
    </div>
  );
}

/** Memoized: streamed quote rows re-render the workbench, but the form's
 *  inputs (scenario object, disabled flag, reserve) are unchanged by them. */
export const ScenarioForm = memo(ScenarioFormImpl);
