/**
 * Ladder executor — server-side orchestration of the quote ladder.
 * Streams rows as they land (NDJSON), honors upstream pacing, aborts on
 * consecutive hard failures, and optionally refines the cliff boundary.
 */
import { jupiterPlanLabel } from "@/lib/env";
import { log } from "@/lib/log";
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
import { NoRouteError, quote, referencePrices, type PriceResult } from "@/lib/providers/jupiter";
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
  /**
   * Reference prices started elsewhere (the route begins them alongside mint
   * verification). `undefined` fetches here; `null` means the prefetch failed.
   */
  prices?: Record<string, PriceResult> | null;
}

export async function runLadder(
  scenario: Scenario,
  ctx: LadderContext,
  emit: (e: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<CapacityResult> {
  const { collateralMint, debtMint, slippageBps, engines, ladderUsd, impactConstraintPct, exposureUsd } = scenario;
  emit({ type: "meta", startedAt: Date.now(), sizes: ladderUsd, engines });

  const priceMap = ctx.prices === undefined ? await referencePrices([collateralMint, debtMint]) : ctx.prices;
  const cPrice = priceMap?.[collateralMint];
  const dPrice = priceMap?.[debtMint];
  if (!cPrice || !dPrice) {
    throw Object.assign(new Error("No reference price for one or both assets"), { code: "no_reference_price" });
  }
  const collateral: ReferencePrice = {
    mint: collateralMint,
    usdPrice: cPrice.usdPrice,
    decimals: ctx.collateralDecimals,
    source: "jupiter-price-v3",
    plan: jupiterPlanLabel(),
    retrievedAt: cPrice.retrievedAt ?? Date.now(),
    blockId: cPrice.blockId ? String(cPrice.blockId) : undefined,
  };
  const debt: ReferencePrice = {
    mint: debtMint,
    usdPrice: dPrice.usdPrice,
    decimals: ctx.debtDecimals,
    source: "jupiter-price-v3",
    plan: jupiterPlanLabel(),
    retrievedAt: dPrice.retrievedAt ?? Date.now(),
    blockId: dPrice.blockId ? String(dPrice.blockId) : undefined,
  };
  emit({ type: "price", collateral, debt });

  const prices = { collateral, debt };
  const decimals = { collateral: ctx.collateralDecimals, debt: ctx.debtDecimals };

  // sizing: USD ladder sizes → raw input amounts (integer-safe)
  const sizes = ladderUsd;
  const rows: QuoteRow[] = [];

  // `upstream` marks a failure of the quote provider itself; only those count
  // toward the consecutive-failure stop. Local sizing errors (a size below one
  // raw unit) and no-route answers are answers, not an outage to back away from.
  const quoteOne = async (engine: Engine, sizeUsd: number): Promise<{ row: QuoteRow; upstream: boolean }> => {
    let inputRaw: bigint;
    try {
      inputRaw = rawForUsd(sizeUsd, collateral.usdPrice, ctx.collateralDecimals);
    } catch (err) {
      // A size that can't be expressed in raw units (below one unit at this
      // price, or beyond integer-safe range) must fail this rung, not the run.
      return {
        upstream: false,
        row: enrichQuote(
          {
            sizeUsd,
            engine,
            inputRaw: "0",
            outRaw: undefined,
            legs: [],
            quoteAt: Date.now(),
            status: "failed",
            error: err instanceof Error ? err.message : "Size can’t be expressed in raw units",
          },
          prices,
          decimals,
        ),
      };
    }
    // A size below one raw unit at this price (e.g. $1 of a $200k token)
    // can never be quoted — record it failed instead of sending amount=0.
    if (inputRaw === 0n) {
      return {
        upstream: false,
        row: enrichQuote(
          { sizeUsd, engine, inputRaw: "0", outRaw: undefined, legs: [], quoteAt: Date.now(), status: "failed", error: "Size rounds below one raw token unit at the reference price" },
          prices,
          decimals,
        ),
      };
    }
    try {
      const q = await quote({
        inputMint: collateralMint,
        outputMint: debtMint,
        amountRaw: inputRaw.toString(),
        slippageBps,
        engine,
        signal,
      });
      return {
        upstream: false,
        row: enrichQuote(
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
        ),
      };
    } catch (err) {
      if (err instanceof NoRouteError) {
        return {
          upstream: false,
          row: enrichQuote(
            { sizeUsd, engine, inputRaw: inputRaw.toString(), outRaw: undefined, legs: [], quoteAt: Date.now(), status: "no_route", error: "No executable route" },
            prices,
            decimals,
          ),
        };
      }
      const message = err instanceof ProviderError ? err.message : err instanceof Error ? err.message : "Quote failed";
      return {
        upstream: true,
        row: enrichQuote(
          { sizeUsd, engine, inputRaw: inputRaw.toString(), outRaw: undefined, legs: [], quoteAt: Date.now(), status: "failed", error: message },
          prices,
          decimals,
        ),
      };
    }
  };

  let consecutiveHardFails = 0;
  // Sizes ascending, each size attempted on every enabled lane in configured
  // order (CALCULATIONS §4). Interleaving lanes per size keeps the streamed
  // table comparable row-by-row and lets a healthy lane reset the failure
  // counter while a dead lane is being probed.
  outer: for (const sizeUsd of sizes) {
    for (const engine of engines) {
      if (signal?.aborted) break outer;
      const { row, upstream } = await quoteOne(engine, sizeUsd);
      rows.push(row);
      emit({ type: "row", row });
      consecutiveHardFails = upstream ? consecutiveHardFails + 1 : 0;
      if (consecutiveHardFails >= 3) {
        log.warn("ladder aborted after consecutive failures", { engine, sizeUsd });
        break outer;
      }
    }
  }

  // bounded refinement between last pass and first fail (docs/CALCULATIONS §4)
  const firstPass = buildCapacity(rows, exposureUsd, impactConstraintPct);
  emit({ type: "capacity", capacity: firstPass });

  const cliff = firstPass.cliffIndex;
  const lastPass = firstPass.maxObservedPassingUsd;
  // Refine only a genuine constraint violation: if the first non-passing
  // size is an upstream failure / no-route, bisection quotes spend the
  // gate budget probing an outage, not a boundary.
  const cliffRow = cliff !== null ? firstPass.rows[cliff] : null;
  if (cliff !== null && lastPass !== null && lastPass > 0 && cliffRow?.status === "quoted" && firstPass.rows[cliff].sizeUsd > lastPass) {
    const firstFailUsd = firstPass.rows[cliff].sizeUsd;
    const engine: Engine = firstPass.rows[cliff].engine;
    const targets = refinementTargets(lastPass, firstFailUsd, 3);
    for (const t of targets) {
      if (signal?.aborted) break;
      const { row } = await quoteOne(engine, t);
      rows.push(row);
      emit({ type: "row", row });
    }
    const refined = buildCapacity(rows, exposureUsd, impactConstraintPct);
    emit({ type: "capacity", capacity: refined });
    return refined;
  }

  return firstPass;
}
