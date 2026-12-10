import { NextRequest } from "next/server";
import type { z } from "zod";
import { LadderContextSchema, ScenarioSchema } from "@/lib/schemas";
import { verifyMint } from "@/lib/providers/solana";
import { referencePrices } from "@/lib/providers/jupiter";
import { guard, clientIp, errorResponse } from "@/lib/api";
import { log } from "@/lib/log";
import { acquireLadderSlot } from "@/lib/rate";
import { runLadder, type StreamEvent } from "@/lib/analysis/ladder";
import { buildReport } from "@/lib/analysis/report";
import { fetchTokenIdentity } from "@/lib/analysis/identity";
import { fetchMarketQuality } from "@/lib/analysis/market-data";
import { fetchConcentration } from "@/lib/analysis/concentration";
import { saveReport } from "@/lib/reportStore";
import { rawQuotesFromRows } from "@/lib/raw-quotes";
import type { AnalysisReport, MarketQuality, ReferencePrice } from "@/lib/types";

export const maxDuration = 120;

type LadderStreamEvent =
  | StreamEvent
  | { type: "mints"; collateral: unknown; debt: unknown }
  | { type: "report"; id: string; report: AnalysisReport };

/**
 * NDJSON streaming ladder run: mints → meta → price → row* → capacity* → report.
 *
 * The run ends by assembling the reading itself, from its own quotes and
 * the reference prices it sized them with, so the verdict, the chart and
 * the table all describe the same numbers, and the client makes no second
 * request (which re-fetched a price paced ~2s behind the last quote).
 * Token, market and holder context is gathered while the quotes run; those
 * reads use other gates and are usually warm from the page.
 *
 * Client abort cancels upstream work via the request signal.
 * The concurrency slot is released exactly once on every path
 * (success, setup failure, stream cancel) — see acquireLadderSlot.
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
  const parsed = ScenarioSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("invalid_scenario", "Invalid scenario.", 400, parsed.error.issues);
  }
  const scenario = parsed.data;
  // Optional, and never fatal: a malformed context is read server-side instead.
  const held = LadderContextSchema.safeParse((body as { context?: unknown }).context);
  const clientContext = held.success ? held.data : null;

  const slot = acquireLadderSlot(clientIp(req));
  if (!slot) {
    return errorResponse("too_many_runs", "Two runs from your network are already going. Wait for one to finish, then run again.", 429);
  }

  // Wrap setup so every early return releases the slot (previously 404s
  // leaked slots forever once the limit was actually enforced).
  let collateralMintInfo: Awaited<ReturnType<typeof verifyMint>>;
  let debtMintInfo: Awaited<ReturnType<typeof verifyMint>>;
  let priceMap: Awaited<ReturnType<typeof referencePrices>> | null;
  try {
    // Prices don't depend on the mint accounts: run them in the same batch so
    // the first quote waits for the slower read, not the sum of both.
    [collateralMintInfo, debtMintInfo, priceMap] = await Promise.all([
      verifyMint(scenario.collateralMint),
      verifyMint(scenario.debtMint),
      referencePrices([scenario.collateralMint, scenario.debtMint]).catch(() => null),
    ]);
  } catch (err) {
    slot.release();
    return errorResponse("upstream_unavailable", "Ladder setup failed.", 502, String(err instanceof Error ? err.message : err));
  }
  if (!collateralMintInfo) {
    slot.release();
    return errorResponse("not_found", "Collateral mint doesn’t exist onchain.", 404);
  }
  if (!debtMintInfo) {
    slot.release();
    return errorResponse("not_found", "Debt mint doesn’t exist onchain.", 404);
  }

  const encoder = new TextEncoder();
  const signal = req.signal;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: LadderStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          closed = true;
        }
      };
      // Context for the reading: what the page holds, so the reading agrees
      // with the dossier beside it; anything it lacks is read while the
      // quotes run. Each degrades to absent on failure, as in POST /api/report.
      const mintAddr = scenario.collateralMint;
      const context = Promise.all([
        clientContext?.token ?? fetchTokenIdentity(mintAddr).catch(() => null),
        (clientContext?.market && heldMarket(clientContext.market)) ?? fetchMarketQuality(mintAddr).catch(() => null),
        clientContext?.concentration ??
          fetchConcentration(mintAddr)
            .then((r) => r.concentration)
            .catch(() => null),
      ]);
      let prices: { collateral: ReferencePrice; debt: ReferencePrice } | null = null;
      try {
        // mint decimals first — the client needs debt decimals for display
        // even if the quote stream later fails
        send({ type: "mints", collateral: collateralMintInfo, debt: debtMintInfo });
        const capacity = await runLadder(
          scenario,
          { collateralDecimals: collateralMintInfo.decimals, debtDecimals: debtMintInfo.decimals, prices: priceMap },
          (e) => {
            if (e.type === "price") prices = { collateral: e.collateral, debt: e.debt };
            send(e);
          },
          signal,
        );
        if (!signal.aborted && prices) {
          const [token, market, concentration] = await context;
          const { collateral, debt } = prices as { collateral: ReferencePrice; debt: ReferencePrice };
          try {
            const report = buildReport({
              scenario,
              mint: collateralMintInfo,
              debtVerification: { decimals: debtMintInfo.decimals },
              token,
              market,
              concentration,
              prices: [collateral, debt],
              rawQuotes: rawQuotesFromRows(capacity.rows),
            });
            send({ type: "report", id: saveReport(report), report });
          } catch (err) {
            // The client falls back to POST /api/report with its rows.
            log.error("ladder report assembly failed", { message: err instanceof Error ? err.message : String(err) });
          }
        }
      } catch (err) {
        const code = (err as { code?: string }).code ?? "ladder_failed";
        const message = err instanceof Error ? err.message : "Ladder run failed";
        log.error("ladder stream failed", { code, message });
        send({ type: "error", code, message });
      } finally {
        closed = true;
        slot.release();
        try {
          controller.close();
        } catch {
          // already closed by cancel()
        }
      }
    },
    cancel() {
      closed = true;
      slot.release();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}

/** The stored-reading schema allows null pool figures; the live type reads them as 0. */
function heldMarket(m: NonNullable<z.infer<typeof LadderContextSchema>["market"]>): MarketQuality {
  return {
    ...m,
    pools: m.pools.map((p) => ({
      ...p,
      reserveUsd: p.reserveUsd ?? 0,
      volumeUsd24h: p.volumeUsd24h ?? 0,
      priceUsd: p.priceUsd ?? 0,
      createdAt: p.createdAt ?? undefined,
    })),
  };
}
