/**
 * Ladder executor — server-side orchestration of the quote ladder.
 * Streams rows as they land (NDJSON), honors upstream pacing, aborts on
 * consecutive hard failures, and optionally refines the cliff boundary.
 */
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { USDC_MINT } from "@/lib/addr";
import type {
  CapacityResult,
  Engine,
  QuoteRow,
  ReferencePrice,
  Scenario,
} from "@/lib/types";
import { rawForUsd } from "@/lib/calc/price";
import { buildCapacity, refinementTargets } from "@/lib/calc/capacity";
import { enrichQuote } from "@/lib/calc/quote";
import { NoRouteError, quote, referencePrices } from "@/lib/providers/jupiter";
import { ProviderError } from "@/lib/providers/http";

export type StreamEvent =
  | { type: "meta"; startedAt: number; sizes: number[]; engines: Engine[] }
  | { type: "price"; collateral: ReferencePrice; debt: ReferencePrice }
  | { type: "row"; row: QuoteRow }
  | { type: "capacity"; capacity: CapacityResult }
  | { type: "error"; code: string; message: string };

export interface LadderContext {
  collateralDecimals: number;
  debtDecimals: number;
}

export async function runLadder(
  scenario: Scenario,
  ctx: LadderContext,
  emit: (e: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<CapacityResult> {
  const { collateralMint, debtMint, slippageBps, engines, ladderUsd, impactConstraintPct, exposureUsd } = scenario;
  emit({ type: "meta", startedAt: Date.now(), sizes: ladderUsd, engines });

  const priceMap = await referencePrices([collateralMint, debtMint]);
  const cPrice = priceMap[collateralMint];
  const dPrice = priceMap[debtMint];
  if (!cPrice || !dPrice) {
    throw Object.assign(new Error("reference prices unavailable for one or both assets"), { code: "no_reference_price" });
  }
  const collateral: ReferencePrice = {
    mint: collateralMint,
    usdPrice: cPrice.usdPrice,
    decimals: ctx.collateralDecimals,
    source: "jupiter-price-v3",
    retrievedAt: Date.now(),
    blockId: cPrice.blockId ? String(cPrice.blockId) : undefined,
  };
  const debt: ReferencePrice = {
    mint: debtMint,
    usdPrice: dPrice.usdPrice,
    decimals: ctx.debtDecimals,
    source: "jupiter-price-v3",
    retrievedAt: Date.now(),
    blockId: dPrice.blockId ? String(dPrice.blockId) : undefined,
  };
  emit({ type: "price", collateral, debt });

  const prices = { collateral, debt };
  const decimals = { collateral: ctx.collateralDecimals, debt: ctx.debtDecimals };

  // sizing: USD ladder sizes → raw input amounts (integer-safe)
  const sizes = ladderUsd;
  const rows: QuoteRow[] = [];

  const quoteOne = async (engine: Engine, sizeUsd: number): Promise<QuoteRow> => {
    const inputRaw = rawForUsd(sizeUsd, collateral.usdPrice, ctx.collateralDecimals);
    try {
      const q = await quote({
        inputMint: collateralMint,
        outputMint: debtMint,
        amountRaw: inputRaw.toString(),
        slippageBps,
        engine,
      });
      return enrichQuote(
        {
          sizeUsd,
          engine,
          inputRaw: inputRaw.toString(),
          outRaw: q.outAmountRaw,
          otherRaw: q.otherAmountThresholdRaw,
          priceImpactPct: q.priceImpactPct,
          legs: q.legs,
          router: q.router,
          quoteAt: q.quoteAt,
        },
        prices,
        decimals,
      );
    } catch (err) {
      if (err instanceof NoRouteError) {
        return enrichQuote(
          { sizeUsd, engine, inputRaw: inputRaw.toString(), outRaw: undefined, legs: [], quoteAt: Date.now(), status: "no_route", error: "no executable route" },
          prices,
          decimals,
        );
      }
      const message = err instanceof ProviderError ? err.message : err instanceof Error ? err.message : "quote failed";
      return enrichQuote(
        { sizeUsd, engine, inputRaw: inputRaw.toString(), outRaw: undefined, legs: [], quoteAt: Date.now(), status: "failed", error: message },
        prices,
        decimals,
      );
    }
  };

  let consecutiveHardFails = 0;
  outer: for (const engine of engines) {
    for (const sizeUsd of sizes) {
      if (signal?.aborted) break outer;
      const row = await quoteOne(engine, sizeUsd);
      rows.push(row);
      emit({ type: "row", row });
      const hardFail = row.status === "failed" && !/route/i.test(row.error ?? "");
      consecutiveHardFails = hardFail ? consecutiveHardFails + 1 : 0;
      if (consecutiveHardFails >= 3) {
        log.warn("ladder aborted after consecutive failures", { engine });
        break outer;
      }
    }
  }

  // bounded refinement between last pass and first fail (docs/CALCULATIONS §4)
  const firstPass = buildCapacity(rows, exposureUsd, impactConstraintPct);
  emit({ type: "capacity", capacity: firstPass });

  const cliff = firstPass.cliffIndex;
  const lastPass = firstPass.maxObservedPassingUsd;
  if (cliff !== null && lastPass !== null && lastPass > 0) {
    const firstFailUsd = firstPass.rows[cliff].sizeUsd;
    const engine: Engine = firstPass.rows[cliff].engine;
    const targets = refinementTargets(lastPass, firstFailUsd, 3);
    for (const t of targets) {
      if (signal?.aborted) break;
      const row = await quoteOne(engine, t);
      rows.push(row);
      emit({ type: "row", row });
    }
    const refined = buildCapacity(rows, exposureUsd, impactConstraintPct);
    emit({ type: "capacity", capacity: refined });
    return refined;
  }

  return firstPass;
}

export function defaultDebtMint(): string {
  return USDC_MINT;
}

export function jupiterPlanLabel(): "free-key" | "keyless" {
  return env.jupiterKey ? "free-key" : "keyless";
}
