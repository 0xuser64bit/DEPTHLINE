import { NextRequest } from "next/server";
import { QuoteRequestSchema } from "@/lib/schemas";
import { verifyMint } from "@/lib/providers/solana";
import { referencePrices, quote, NoRouteError } from "@/lib/providers/jupiter";
import { enrichQuote } from "@/lib/calc/quote";
import { rawForUsd } from "@/lib/calc/price";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { jupiterPlanLabel } from "@/lib/env";
import { log } from "@/lib/log";
import type { ReferencePrice } from "@/lib/types";


/** Single quote — scenario preview + lane comparison. */
export async function POST(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("invalid_body", "Request body must be valid JSON.", 400);
  }
  const parsed = QuoteRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("invalid_input", "Invalid quote request.", 400, parsed.error.issues);
  }
  const q = parsed.data;

  try {
    // verified mint decimals are the normalization source; collateral, debt
    // and prices are independent reads (previously debt verification waited
    // for the first two to finish)
    const [mint, debt, priceMap] = await Promise.all([
      verifyMint(q.collateralMint),
      verifyMint(q.debtMint),
      referencePrices([q.collateralMint, q.debtMint]),
    ]);
    if (!mint) return errorResponse("not_found", "Collateral mint doesn’t exist onchain.", 404);
    if (!debt) return errorResponse("not_found", "Debt mint doesn’t exist onchain.", 404);
    const cPrice = priceMap[q.collateralMint];
    const dPrice = priceMap[q.debtMint];
    if (!cPrice || !dPrice) {
      return errorResponse("no_reference_price", "No reference price for one or both assets.", 502);
    }

    const collateral: ReferencePrice = { mint: q.collateralMint, usdPrice: cPrice.usdPrice, decimals: mint.decimals, source: "jupiter-price-v3", plan: jupiterPlanLabel(), retrievedAt: cPrice.retrievedAt ?? Date.now() };
    const debtRef: ReferencePrice = { mint: q.debtMint, usdPrice: dPrice.usdPrice, decimals: debt.decimals, source: "jupiter-price-v3", plan: jupiterPlanLabel(), retrievedAt: dPrice.retrievedAt ?? Date.now() };
    let inputRaw: bigint;
    try {
      inputRaw = rawForUsd(q.sizeUsd, collateral.usdPrice, mint.decimals);
    } catch (err) {
      return okResponse({
        row: {
          sizeUsd: q.sizeUsd,
          engine: q.engine,
          status: "failed",
          inputRaw: "0",
          quoteAt: Date.now(),
          error: err instanceof Error ? err.message : "Size can’t be expressed in raw units",
        },
        referencePrices: [collateral, debtRef],
      });
    }
    if (inputRaw === 0n) {
      return okResponse({
        row: {
          sizeUsd: q.sizeUsd,
          engine: q.engine,
          status: "failed",
          inputRaw: "0",
          quoteAt: Date.now(),
          error: "Size rounds below one raw token unit at the reference price",
        },
        referencePrices: [collateral, debtRef],
      });
    }

    try {
      const quote_ = await quote({
        inputMint: q.collateralMint,
        outputMint: q.debtMint,
        amountRaw: inputRaw.toString(),
        slippageBps: q.slippageBps,
        engine: q.engine,
      });
      const row = enrichQuote(
        {
          sizeUsd: q.sizeUsd,
          engine: q.engine,
          inputRaw: inputRaw.toString(),
          outRaw: quote_.outAmountRaw,
          otherRaw: quote_.otherAmountThresholdRaw,
          priceImpactPct: quote_.priceImpactPct,
          legs: quote_.legs,
          router: quote_.router,
          quoteAt: quote_.quoteAt,
        },
        { collateral, debt: debtRef },
        { collateral: mint.decimals, debt: debt.decimals },
      );
      return okResponse({ row, referencePrices: [collateral, debtRef] });
    } catch (err) {
      if (err instanceof NoRouteError) {
        return okResponse({
          row: {
            sizeUsd: q.sizeUsd,
            engine: q.engine,
            status: "no_route",
            inputRaw: inputRaw.toString(),
            quoteAt: Date.now(),
            error: "No executable route",
          },
          referencePrices: [collateral, debtRef],
        });
      }
      return okResponse({
        row: {
          sizeUsd: q.sizeUsd,
          engine: q.engine,
          status: "failed",
          inputRaw: inputRaw.toString(),
          quoteAt: Date.now(),
          error: err instanceof Error ? err.message : "quote failed",
        },
        referencePrices: [collateral, debtRef],
      });
    }
  } catch (err) {
    log.error("quote route failed", { engine: q.engine, error: err instanceof Error ? err.message : String(err) });
    return errorResponse("upstream_unavailable", "Quote pipeline failed.", 502, String(err instanceof Error ? err.message : err));
  }
}
