import { NextRequest } from "next/server";
import { ScenarioSchema } from "@/lib/schemas";
import { verifyMint } from "@/lib/providers/solana";
import { guard, errorResponse } from "@/lib/api";
import { ladderSlots } from "@/lib/rate";
import { runLadder, type StreamEvent } from "@/lib/analysis/ladder";

export const maxDuration = 120;

/**
 * NDJSON streaming ladder run: meta → price → row* → capacity*.
 * Client abort cancels upstream work via the request signal.
 */
export async function POST(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("invalid_body", "request body must be JSON", 400);
  }
  const parsed = ScenarioSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("invalid_scenario", "invalid scenario", 400, parsed.error.issues);
  }
  const scenario = parsed.data;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const slots = ladderSlots(ip);
  if (slots.used >= slots.max) {
    return errorResponse("too_many_runs", "concurrent run limit reached for your address", 429);
  }
  slots.used += 1;

  try {
    // verified mint decimals are the sizing source of truth
    const [collateralMintInfo, debtMintInfo] = await Promise.all([
      verifyMint(scenario.collateralMint),
      verifyMint(scenario.debtMint),
    ]);
    if (!collateralMintInfo) {
      return errorResponse("not_found", "collateral mint not found onchain", 404);
    }
    if (!debtMintInfo) {
      return errorResponse("not_found", "debt mint not found onchain", 404);
    }

    const encoder = new TextEncoder();
    const signal = req.signal;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (e: StreamEvent) => {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        };
        try {
          await runLadder(
            scenario,
            { collateralDecimals: collateralMintInfo.decimals, debtDecimals: debtMintInfo.decimals },
            send,
            signal,
          );
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: "mints",
                collateral: collateralMintInfo,
                debt: debtMintInfo,
              }) + "\n",
            ),
          );
        } catch (err) {
          const code = (err as { code?: string }).code ?? "ladder_failed";
          send({
            type: "error",
            code,
            message: err instanceof Error ? err.message : "ladder run failed",
          });
        } finally {
          slots.used = Math.max(0, slots.used - 1);
          controller.close();
        }
      },
      cancel() {
        slots.used = Math.max(0, slots.used - 1);
      },
    });

    return new Response(stream, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      },
    });
  } catch (err) {
    slots.used = Math.max(0, slots.used - 1);
    return errorResponse("upstream_unavailable", "ladder setup failed", 502, String(err instanceof Error ? err.message : err));
  }
}
