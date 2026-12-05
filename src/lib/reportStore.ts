/**
 * In-memory report store for share links (TTL'd). An optimization, not a
 * dependency: expired links fall back to re-running the analysis.
 */
import { env } from "@/lib/env";
import type { AnalysisReport } from "@/lib/types";

type Entry = { report: AnalysisReport; expiresAt: number };
const store = new Map<string, Entry>();

function id(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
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
