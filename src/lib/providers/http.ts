import { z } from "zod";
import { log } from "@/lib/log";
import { backoffDelay, retryAfterHeader } from "./gate";

/**
 * Shared JSON fetch with timeout + bounded retries.
 * Retries: 429 (with upstream hint), 408, 5xx, network errors.
 * No retry: other 4xx (client errors never fix themselves).
 */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly detail?: unknown,
    /** the upstream's Retry-After / reset hint on a 429, when it sent one */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

const TIMEOUT_MS = 20_000;

/** Backoff that wakes immediately when the caller aborts (client gone). */
function abortableSleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (!signal) return new Promise((r) => setTimeout(r, ms));
  if (signal.aborted) return Promise.reject(new ProviderError("aborted"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new ProviderError("aborted"));
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchJson<T extends z.ZodTypeAny>(
  url: string,
  schema: T,
  opts: {
    init?: RequestInit;
    label: string;
    retries?: number;
    ok404AsNull?: boolean;
    /**
     * "throw": a 429 fails at once (with the upstream's hint) instead of
     * being retried. For per-minute budgets, where a retry seconds later is
     * refused again and spends another call.
     */
    on429?: "retry" | "throw";
  },
): Promise<{ data: z.output<T> | null; status: number }> {
  const retries = opts.retries ?? 2;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      // Combine the caller's abort signal (e.g. client disconnect mid-ladder)
      // with our per-attempt timeout; neither may be silently dropped.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      const callerSignal = opts.init?.signal;
      const onCallerAbort = () => ctrl.abort();
      if (callerSignal) {
        if (callerSignal.aborted) ctrl.abort();
        else callerSignal.addEventListener("abort", onCallerAbort, { once: true });
      }
      let res: Response;
      try {
        res = await fetch(url, { ...opts.init, signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
        callerSignal?.removeEventListener("abort", onCallerAbort);
      }

      if (res.status === 404 && opts.ok404AsNull) {
        return { data: null, status: 404 };
      }

      if (res.status === 429 && opts.on429 === "throw") {
        throw new ProviderError(`${opts.label} → 429`, 429, undefined, retryAfterHeader(res.headers));
      }
      if (res.status === 429 || res.status === 408 || res.status >= 500) {
        lastErr = new ProviderError(`${opts.label} → ${res.status}`, res.status);
        if (attempt < retries) {
          const delay = backoffDelay(attempt, retryAfterHeader(res.headers));
          log.warn("http retry", { label: opts.label, status: res.status, delay });
          await abortableSleep(delay, opts.init?.signal);
          continue;
        }
        throw lastErr;
      }

      if (!res.ok) {
        throw new ProviderError(`${opts.label} → ${res.status}`, res.status, await res.text().catch(() => undefined));
      }

      const json = await res.json();
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new ProviderError(`${opts.label} → response schema mismatch`, res.status, parsed.error.issues);
      }
      return { data: parsed.data, status: res.status };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      // caller aborted (client gone) — never retry into a dead request
      if (opts.init?.signal?.aborted) {
        throw new ProviderError(`${opts.label} → aborted`, undefined, String(err));
      }
      // network error / timeout abort
      lastErr = err;
      if (attempt < retries) {
        const delay = backoffDelay(attempt);
        log.warn("http retry (network)", { label: opts.label, delay });
        await abortableSleep(delay, opts.init?.signal);
        continue;
      }
      throw new ProviderError(`${opts.label} → network failure`, undefined, String(err));
    }
  }
  throw lastErr instanceof Error ? lastErr : new ProviderError(`${opts.label} → failed`);
}
