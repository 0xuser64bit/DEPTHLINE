"use client";

import { useEffect, useState } from "react";
import { isValidSolanaAddress } from "@/lib/addr";
import type { TokenSearchResult } from "@/lib/types";

export type TokenSearchStatus = "idle" | "loading" | "ready" | "error";

/**
 * Token lookup by symbol or name, debounced and abortable. A full valid mint
 * is skipped: it opens directly without spending a search. Results from a
 * previous query are never shown against a newer one.
 */
export function useTokenSearch(query: string): { results: TokenSearchResult[]; status: TokenSearchStatus } {
  const q = query.trim();
  const enabled = q.length >= 2 && !isValidSolanaAddress(q);
  const [state, setState] = useState<{
    q: string;
    results: TokenSearchResult[];
    status: TokenSearchStatus;
  }>({ q: "", results: [], status: "idle" });

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      if (ctrl.signal.aborted) return;
      setState({ q, results: [], status: "loading" });
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        const body = await res.json().catch(() => null);
        if (ctrl.signal.aborted) return;
        const tokens = body?.ok && Array.isArray(body.data?.tokens) ? (body.data.tokens as TokenSearchResult[]) : null;
        if (tokens) setState({ q, results: tokens, status: "ready" });
        else setState({ q, results: [], status: "error" });
      } catch {
        if (ctrl.signal.aborted) return;
        setState({ q, results: [], status: "error" });
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, enabled]);

  if (!enabled) return { results: [], status: "idle" };
  if (state.q !== q) return { results: [], status: "idle" };
  return { results: state.results, status: state.status };
}
