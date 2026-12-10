/**
 * NDJSON parser for /api/ladder. Pure stream → events, so the buffering
 * rules (lines can split across chunks; a cut trailing line is not an event)
 * are testable without a browser.
 */
import type { AnalysisReport, CapacityResult, QuoteRow, ReferencePrice } from "@/lib/types";

export type LadderEvent =
  | { type: "meta"; startedAt: number; sizes: number[]; engines: string[] }
  | { type: "mints"; collateral: unknown; debt: { decimals: number } }
  | { type: "price"; collateral: ReferencePrice; debt: ReferencePrice }
  | { type: "row"; row: QuoteRow }
  | { type: "capacity"; capacity: CapacityResult }
  /** the assembled reading — the run's last event when it completes */
  | { type: "report"; id: string; report: AnalysisReport }
  | { type: "error"; code: string; message: string };

/**
 * Yields one event per complete line. Throws on malformed JSON (a corrupt
 * stream should be visible), and silently drops an incomplete trailing line
 * when the stream ends early.
 */
export async function* ladderEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<LadderEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) yield JSON.parse(trimmed) as LadderEvent;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * What the reader sees when /api/ladder answers with an error before the
 * stream starts. The route's own JSON message is preferred; a bare status
 * (a platform timeout page, a proxy error) gets a sentence instead of
 * "HTTP 504".
 */
export function ladderStartProblem(status: number, message?: string | null): { title: string; detail: string } {
  const title =
    status === 429
      ? "Too many runs at once"
      : status >= 500
        ? "The quote run couldn’t start"
        : "The quote run was rejected";
  return {
    title,
    detail:
      message?.trim() || status !== 429
        ? responseProblem(status, message)
        : "Another run is still going. Wait for it to finish, then run again.",
  };
}

/**
 * One sentence for an API response that failed: the route's own message
 * when it sent one, otherwise what the status means. Server-side failures
 * may clear, so they end with the retry hint (never twice).
 */
export function responseProblem(status: number, message?: string | null): string {
  let detail = message?.trim() || "";
  if (!detail) {
    detail =
      status === 502 || status === 503 || status === 504
        ? `The server didn’t answer in time (HTTP ${status}).`
        : status >= 500
          ? `The server hit an error (HTTP ${status}).`
          : `The server refused the request (HTTP ${status}).`;
  }
  if (status >= 500 && !/try again|retry|run again/i.test(detail)) {
    detail = `${/[.!?…]$/.test(detail) ? detail : `${detail}.`} Try again in a moment.`;
  }
  return detail;
}
