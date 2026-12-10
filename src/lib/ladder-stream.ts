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
