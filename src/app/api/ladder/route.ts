import { NextRequest } from "next/server";
import { ScenarioSchema } from "@/lib/schemas";
import { verifyMint } from "@/lib/providers/solana";
import { referencePrices } from "@/lib/providers/jupiter";
import { guard, clientIp, errorResponse } from "@/lib/api";
import { log } from "@/lib/log";
import { acquireLadderSlot } from "@/lib/rate";
import { runLadder, type StreamEvent } from "@/lib/analysis/ladder";

export const maxDuration = 120;

/**
 * NDJSON streaming ladder run: meta → price → row* → capacity*.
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

  const slot = acquireLadderSlot(clientIp(req));
  if (!slot) {
    return errorResponse("too_many_runs", "Too many concurrent runs for your address — retry shortly.", 429);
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
      const send = (e: StreamEvent | { type: "mints"; collateral: unknown; debt: unknown }) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          closed = true;
        }
      };
      try {
        // mint decimals first — the client needs debt decimals for display
        // even if the quote stream later fails
        send({ type: "mints", collateral: collateralMintInfo, debt: debtMintInfo });
        await runLadder(
          scenario,
          { collateralDecimals: collateralMintInfo.decimals, debtDecimals: debtMintInfo.decimals, prices: priceMap },
          send,
          signal,
        );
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
