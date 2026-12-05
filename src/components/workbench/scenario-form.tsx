"use client";

import { memo } from "react";
import { Input, Select, Label } from "@/components/ui/controls";
import type { Engine, Scenario } from "@/lib/types";
import { defaultLadder } from "@/lib/calc/capacity";

const ENGINE_LABEL: Record<Engine, string> = {
  "onchain-dex": "Onchain DEX (Metis routing — pools only)",
  "aggregated-rfq": "Aggregated (may include RFQ market makers)",
};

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

  const ladderText = scenario.ladderUsd.join(", ");
  const setLadder = (v: string) => {
    const sizes = v
      .split(/[,\s]+/)
      .map((x) => Number(x.replace(/[,$k]/gi, (m) => (m.toLowerCase() === "k" ? "000" : ""))))
      .filter((n) => Number.isFinite(n) && n > 0)
      .slice(0, 12);
    if (sizes.length > 0) patch({ ladderUsd: sizes });
  };

  const resetLadder = () => patch({ ladderUsd: defaultLadder(totalReserveUsd) });

  return (
    <div className="panel px-5 py-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Label hint="USD">Exposure — required liquidation</Label>
          <Input
            type="number"
            min={1}
            value={scenario.exposureUsd}
            disabled={disabled}
            onChange={(e) => patch({ exposureUsd: Math.max(1, Number(e.target.value) || 0) })}
          />
          <p className="mt-1 text-[10.5px] text-paper-mute">
            collateral value that may need to be sold at once
          </p>
        </div>
        <div>
          <Label hint="%">Impact constraint</Label>
          <Input
            type="number"
            step="0.5"
            min={0.05}
            value={scenario.impactConstraintPct}
            disabled={disabled}
            onChange={(e) => patch({ impactConstraintPct: Number(e.target.value) || 0 })}
          />
          <p className="mt-1 text-[10.5px] text-paper-mute">
            max total execution cost tolerated at liquidation
          </p>
        </div>
        <div>
          <Label hint="bps">Quote slippage</Label>
          <Input
            type="number"
            min={1}
            max={1000}
            value={scenario.slippageBps}
            disabled={disabled}
            onChange={(e) => patch({ slippageBps: Number(e.target.value) || 50 })}
          />
          <p className="mt-1 text-[10.5px] text-paper-mute">worst-case bound on the quote itself</p>
        </div>
        <div>
          <Label hint="USDC default">Debt asset</Label>
          <Select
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
        <Label hint="comma-separated USD sizes, ≤12">Quote ladder</Label>
        <div className="flex gap-2">
          <Input value={ladderText} disabled={disabled} onChange={(e) => setLadder(e.target.value)} className="flex-1" />
          <button
            onClick={resetLadder}
            disabled={disabled}
            className="shrink-0 rounded-md border border-ink-600 px-3 text-xs text-paper-dim hover:border-amber/50 hover:text-amber"
          >
            auto-fit to liquidity
          </button>
        </div>
        <p className="mt-1 text-[10.5px] text-paper-mute">
          {totalReserveUsd !== null
            ? `auto-fit caps the ladder relative to observed reserve liquidity (${Math.round(totalReserveUsd).toLocaleString()} USD, deduped pools)`
            : "sizes are quoted in ascending order; failures stay visible"}
        </p>
      </div>

      <div className="mt-5">
        <Label>Quote lanes</Label>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ENGINE_LABEL) as Engine[]).map((e) => {
            const active = scenario.engines.includes(e);
            return (
              <button
                key={e}
                disabled={disabled}
                onClick={() => toggleEngine(e)}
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
