/**
 * In-memory report store for share links (TTL'd). An optimization, not a
 * dependency: expired links fall back to re-running the analysis.
 */
import { env } from "@/lib/env";
import type { AnalysisReport } from "@/lib/types";

type Entry = { report: AnalysisReport; expiresAt: number };
const store = new Map<string, Entry>();

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Cryptographically random 12-character ID, regenerated on the (astronomically unlikely) collision. */
function id(): string {
  let key: string;
  do {
    const chars: string[] = [];
    while (chars.length < 12) {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      // 252 is the largest multiple of 36 below 256; rejecting bytes at or
      // above it avoids modulo bias in the generated characters.
      for (const b of bytes) if (b < 252) chars.push(ID_ALPHABET[b % ID_ALPHABET.length]);
    }
    key = chars.slice(0, 12).join("");
  } while (store.has(key));
  return key;
}

export function saveReport(report: AnalysisReport): string {
  const key = id();
  store.set(key, { report, expiresAt: Date.now() + env.reportTtlMs });
  if (store.size > 200) {
    const now = Date.now();
    for (const [k, v] of store) if (v.expiresAt <= now) store.delete(k);
    if (store.size > 200) store.delete(store.keys().next().value!);
  }
  return key;
}

export function loadReport(key: string): AnalysisReport | null {
  const e = store.get(key);
  if (!e) return null;
  if (e.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return e.report;
}
