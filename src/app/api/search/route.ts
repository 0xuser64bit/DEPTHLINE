import { NextRequest } from "next/server";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { searchTokens } from "@/lib/providers/jupiter";
import { log } from "@/lib/log";

/**
 * Token lookup by symbol or name, for the search palette and the landing
 * field. Returns only canonical mints; the mint itself is always what opens
 * a preflight.
 */
export async function GET(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q || q.length > 64) {
    return errorResponse("invalid_query", "Search with a token name, symbol or mint (1–64 characters).", 400);
  }

  try {
    const tokens = await searchTokens(q);
    return okResponse({ tokens });
  } catch (err) {
    log.warn("token search failed", { query: q.slice(0, 24), error: err instanceof Error ? err.message : String(err) });
    return errorResponse("search_unavailable", "Token search is unavailable right now.", 502);
  }
}
