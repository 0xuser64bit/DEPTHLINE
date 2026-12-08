import { NextRequest } from "next/server";
import { ReportRequest, buildReport } from "@/lib/analysis/report";
import { saveReport, loadReport } from "@/lib/reportStore";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { verifyMint } from "@/lib/providers/solana";
import { referencePrices } from "@/lib/providers/jupiter";
import { fetchTokenIdentity } from "@/lib/analysis/identity";
import { fetchMarketQuality } from "@/lib/analysis/market-data";
import { fetchConcentration } from "@/lib/analysis/concentration";
import { jupiterPlanLabel } from "@/lib/env";
import { log } from "@/lib/log";
import type { ReferencePrice } from "@/lib/types";

/**
 * Build + persist a report. Integrity boundary: the mint, debt mint and
 * reference prices are verified/fetched server-side (fail-closed);
 * token identity, market structure and concentration are re-assembled
 * server-side (the same cached reads the page just made). If a server
 * re-fetch throws unexpectedly, that section is absent rather than trusting a
 * client-supplied copy. Raw quote outputs come from the client stream; all
 * derived numbers are recomputed.
 */
export async function POST(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("invalid_body", "Request body must be valid JSON.", 400);
  }
  const parsed = ReportRequest.safeParse(body);
  if (!parsed.success) {
    return errorResponse("invalid_report_input", "Invalid report request.", 400, parsed.error.issues);
  }
  const input = parsed.data;
  const { scenario } = input;

  try {
    const [mint, debtMint, priceMap] = await Promise.all([
      verifyMint(scenario.collateralMint),
      verifyMint(scenario.debtMint),
      referencePrices([scenario.collateralMint, scenario.debtMint]).catch(() => null),
    ]);
    if (!mint) return errorResponse("not_found", "Collateral mint doesn’t exist onchain.", 404);
    if (!debtMint) return errorResponse("not_found", "Debt mint doesn’t exist onchain.", 404);
    const cPrice = priceMap?.[scenario.collateralMint];
    const dPrice = priceMap?.[scenario.debtMint];
    if (!cPrice || !dPrice) {
      return errorResponse("no_reference_price", "No reference price for one or both assets.", 502);
    }
    const serverPrices: ReferencePrice[] = [
      {
        mint: scenario.collateralMint,
        usdPrice: cPrice.usdPrice,
        source: "jupiter-price-v3",
        plan: jupiterPlanLabel(),
        retrievedAt: cPrice.retrievedAt ?? Date.now(),
        blockId: cPrice.blockId ? String(cPrice.blockId) : undefined,
        decimals: mint.decimals,
      },
      {
        mint: scenario.debtMint,
        usdPrice: dPrice.usdPrice,
        source: "jupiter-price-v3",
        plan: jupiterPlanLabel(),
        retrievedAt: dPrice.retrievedAt ?? Date.now(),
        blockId: dPrice.blockId ? String(dPrice.blockId) : undefined,
        decimals: debtMint.decimals,
      },
    ];

    // Server re-assembly (cache-warm from the page's own reads). Each input
    // degrades independently to absent on an unexpected failure; unverified
    // client copies are never elevated into a persisted report.
    const [serverToken, serverMarket, serverConcentration] = await Promise.all([
      fetchTokenIdentity(scenario.collateralMint).catch(() => null),
      fetchMarketQuality(scenario.collateralMint).catch(() => null),
      fetchConcentration(scenario.collateralMint)
        .then((r) => r.concentration)
        .catch(() => null),
    ]);

    const report = buildReport({
      ...input,
      mint,
      debtVerification: { decimals: debtMint.decimals },
      prices: serverPrices,
      token: serverToken,
      market: serverMarket,
      concentration: serverConcentration,
    });
    const id = saveReport(report);
    return okResponse({ id, report });
  } catch (err) {
    log.error("report route failed", { error: err instanceof Error ? err.message : String(err) });
    return errorResponse("report_failed", "Couldn’t assemble the report.", 502, String(err instanceof Error ? err.message : err));
  }
}

/** Fetch a stored report (share links). */
export async function GET(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !/^[a-z0-9]{10,14}$/.test(id)) {
    return errorResponse("invalid_id", "Invalid report ID.", 400);
  }
  const report = loadReport(id);
  if (!report) {
    return errorResponse("expired", "This report has expired or wasn’t found — re-run the analysis.", 404);
  }
  return okResponse({ id, report });
}
