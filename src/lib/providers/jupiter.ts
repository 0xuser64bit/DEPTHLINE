/**
 * Jupiter adapter — quotes, reference prices, token metadata.
 *
 * Routing semantics (verified live + docs, Dec 2026):
 *  - GET /swap/v2/build → Metis ONCHAIN routing only (multi-AMM DEX routes).
 *    Raw swap instructions are returned too — we ignore them entirely; nothing
 *    is ever built, signed, or sent.
 *  - GET /swap/v2/order → meta-aggregator; may include RFQ market makers
 *    (router: "jupiterz" etc.). NOT pool liquidity — always labeled as the
 *    aggregated/RFQ lane.
 *  - directRouteOnly=true → single-AMM route (pure pool quote).
 *
 * Rate limits: free key 1 rps, keyless 0.5 rps (sliding window). The Gate
 * serializes calls with minimum spacing; 429s back off honoring
 * x-ratelimit-reset.
 */
import { z } from "zod";
import { env } from "@/lib/env";
import { isValidSolanaAddress, QUOTE_TAKER } from "@/lib/addr";
import type { Engine, TokenSearchResult } from "@/lib/types";
import { JupBuildQuote, JupOrderQuote, JupPriceV3, JupTokenSearch } from "@/lib/schemas";
import { cached, cachedWithMeta, cacheSet } from "@/lib/cache";
import { Gate } from "./gate";
import { ProviderError, fetchJson } from "./http";

const key = env.jupiterKey;
const gate = new Gate(key ? 1050 : 2100);
const BASE = env.jupiterBaseUrl;

function headers(): Record<string, string> {
  return key ? { "x-api-key": key } : {};
}

// ---- reference pricing (Price v3) ------------------------------------------

export interface PriceResult {
  usdPrice: number;
  blockId?: number;
  /** When the batch was actually fetched (preserved across cache hits). */
  retrievedAt: number;
  /** Where it was read: the Price v3 endpoint, or the token search's copy of that feed. */
  endpoint?: "/price/v3" | "/tokens/v2/search";
}

/** A reference price older than this is refetched, never displayed as current. */
export const PRICE_TTL_MS = 10_000;

export async function referencePrices(mints: string[]): Promise<Record<string, PriceResult>> {
  if (mints.length === 0) return {};
  // The id list is a set: order and repetition must not split the cache.
  const ids = [...new Set(mints)].sort().join(",");
  const { value: d, retrievedAt } = await cachedWithMeta(`jup:price:${ids}`, PRICE_TTL_MS, async () => {
    const url = `${BASE}/price/v3?ids=${ids}`;
    const { data } = await gate.run(() =>
      fetchJson(url, JupPriceV3, { label: "jup:price/v3", init: { headers: headers() } }),
    );
    return data ?? {};
  });
  const out: Record<string, PriceResult> = {};
  for (const [mint, v] of Object.entries(d)) {
    if (typeof v.usdPrice !== "number" || !Number.isFinite(v.usdPrice) || v.usdPrice <= 0) continue;
    out[mint] = { usdPrice: v.usdPrice, blockId: v.blockId, retrievedAt, endpoint: "/price/v3" };
  }
  return out;
}

/**
 * One mint's reference price for display. The token search already carries
 * the Price v3 feed's value and block (verified identical), so when that
 * search was fetched within the price TTL its copy is used: the page's
 * identity read then spends one Jupiter request instead of two, and never
 * waits a full pacing interval for the second. Older or absent → Price v3.
 */
export async function displayPrice(mint: string, meta: JupTokenMeta | null): Promise<PriceResult | null> {
  if (
    meta?.usdPrice != null &&
    Number.isFinite(meta.usdPrice) &&
    meta.usdPrice > 0 &&
    Date.now() - meta.retrievedAt <= PRICE_TTL_MS
  ) {
    return {
      usdPrice: meta.usdPrice,
      blockId: meta.priceBlockId ?? undefined,
      retrievedAt: meta.retrievedAt,
      endpoint: "/tokens/v2/search",
    };
  }
  return (await referencePrices([mint]))[mint] ?? null;
}

// ---- token metadata (Token API v2) ------------------------------------------

export interface JupTokenMeta {
  address: string;
  symbol: string;
  name: string;
  icon?: string;
  decimals: number;
  liquidityUsd: number | null;
  organicScoreLabel: "low" | "medium" | "high" | null;
  organicScore: number | null;
  tokenProgram: string | null;
  usdPrice: number | null;
  priceBlockId: number | null;
  retrievedAt: number;
}

type JupSearchRow = z.infer<typeof JupTokenSearch>[number];

function toTokenMeta(row: JupSearchRow): JupTokenMeta {
  const label = row.organicScoreLabel;
  return {
    address: row.id,
    symbol: row.symbol.trim(),
    name: row.name.trim(),
    icon: row.icon ?? undefined,
    decimals: row.decimals,
    liquidityUsd: row.liquidity ?? null,
    organicScore: row.organicScore ?? null,
    organicScoreLabel: label === "low" || label === "medium" || label === "high" ? label : null,
    tokenProgram: row.tokenProgram ?? null,
    usdPrice: row.usdPrice ?? null,
    priceBlockId: row.priceBlockId ?? null,
    retrievedAt: Date.now(),
  };
}

export async function tokenMeta(mint: string): Promise<JupTokenMeta | null> {
  const d = await cached<JupTokenMeta | null>(`jup:token:${mint}`, 600_000, async () => {
    const url = `${BASE}/tokens/v2/search?query=${mint}`;
    const { data } = await gate.run(() =>
      fetchJson(url, JupTokenSearch, { label: "jup:tokens/v2/search", init: { headers: headers() } }),
    );
    const rows = data ?? [];
    const row = rows.find((t) => t.id === mint);
    if (!row) return null;
    return toTokenMeta(row);
  });
  return d;
}

/**
 * Tokens matching a symbol or name. Results are filtered to canonical mints
 * and deduped before they ever reach a link; a short cache keeps keystroke
 * queries from spending the quote gate twice on the same word.
 */
export async function searchTokens(query: string, limit = 8): Promise<TokenSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  return cached<TokenSearchResult[]>(`jup:search:${q.toLowerCase()}`, 120_000, async () => {
    const url = `${BASE}/tokens/v2/search?query=${encodeURIComponent(q)}`;
    const { data } = await gate.run(() =>
      fetchJson(url, JupTokenSearch, { label: "jup:tokens/v2/search", init: { headers: headers() } }),
    );
    const out: TokenSearchResult[] = [];
    const seen = new Set<string>();
    for (const row of data ?? []) {
      if (out.length >= limit) break;
      if (!isValidSolanaAddress(row.id) || seen.has(row.id)) continue;
      const symbol = row.symbol.trim();
      const name = row.name.trim();
      if (!symbol && !name) continue;
      seen.add(row.id);
      // The search response already carries everything /api/mint needs to
      // identify the token: seed its metadata cache so opening a match does
      // not spend another gated Jupiter read.
      cacheSet(`jup:token:${row.id}`, toTokenMeta(row), 600_000);
      out.push({
        address: row.id,
        symbol: symbol || name,
        name: name || symbol,
        icon: row.icon ?? undefined,
        usdPrice: typeof row.usdPrice === "number" && row.usdPrice > 0 ? row.usdPrice : undefined,
        liquidityUsd: typeof row.liquidity === "number" && row.liquidity > 0 ? row.liquidity : undefined,
      });
    }
    return out;
  });
}

// ---- quotes -----------------------------------------------------------------

export interface RawQuote {
  inAmountRaw: string;
  outAmountRaw: string;
  otherAmountThresholdRaw?: string;
  priceImpactPct: number | null;
  legs: { label: string; percent: number; ammKey: string }[];
  router: string | null;
  engine: Engine;
  quoteAt: number;
  slippageBps: number;
}

export interface QuoteParams {
  inputMint: string;
  outputMint: string;
  amountRaw: string;
  slippageBps: number;
  engine: Engine;
  /** restrict to single-AMM routes */
  directRouteOnly?: boolean;
  /** caller abort (e.g. client disconnect) — forwarded to fetch */
  signal?: AbortSignal;
}

export class NoRouteError extends Error {
  constructor(readonly detail: unknown) {
    super("no executable route");
    this.name = "NoRouteError";
  }
}

const ERROR_BODY = z.object({
  error: z.union([z.string(), z.array(z.unknown()), z.object({}).passthrough(), z.null()]).optional(),
  errorDescription: z.string().optional(),
  errorCode: z.union([z.number(), z.string()]).optional(),
  router: z.string().optional(),
});

export async function quote(params: QuoteParams): Promise<RawQuote> {
  const isOnchain = params.engine === "onchain-dex";
  const endpoint = isOnchain ? "/swap/v2/build" : "/swap/v2/order";
  const qs = new URLSearchParams({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amount: params.amountRaw,
    slippageBps: String(params.slippageBps),
  });
  if (isOnchain) qs.set("taker", QUOTE_TAKER);
  if (params.directRouteOnly) qs.set("directRouteOnly", "true");
  const url = `${BASE}${endpoint}?${qs.toString()}`;

  const result = await gate.run(async () => {
    try {
      const { data, status } = await fetchJson(
        url,
        z.union([JupBuildQuote, JupOrderQuote, ERROR_BODY]),
        {
          label: `jup:${endpoint}`,
          init: { headers: { accept: "application/json", ...headers() }, signal: params.signal },
        },
      );
      return { data, status };
    } catch (err) {
      // A routeless pair comes back as HTTP 400 {"error":"No routes found"}
      // (verified live), before any JSON schema sees it. Treat it as the
      // no-route outcome, not an upstream failure: capacity and the verdict
      // depend on the distinction.
      if (err instanceof ProviderError && err.status === 400) {
        const raw = typeof err.detail === "string" ? err.detail : "";
        let message = raw;
        try {
          const parsed = JSON.parse(raw) as { error?: unknown; errorDescription?: string };
          if (typeof parsed.error === "string") message = parsed.error;
          else if (parsed.errorDescription) message = parsed.errorDescription;
        } catch {
          /* non-JSON body */
        }
        if (/route/i.test(message)) throw new NoRouteError(message);
      }
      throw err;
    }
  });

  const body = result.data;
  if (body && typeof body === "object" && "error" in body && body.error !== null && body.error !== undefined) {
    // validation errors (e.g. invalid taker, missing params) come back as error objects
    const message =
      typeof body.error === "string"
        ? body.error
        : body.errorDescription ?? "quote rejected";
    if (message.toLowerCase().includes("no route") || message.toLowerCase().includes("route")) {
      throw new NoRouteError(message);
    }
    throw new ProviderError(`jup:${endpoint} → ${message}`, undefined, body.error);
  }

  if (!body || !("outAmount" in body)) {
    throw new ProviderError(`jup:${endpoint} → unexpected response`, result.status);
  }

  const legs = body.routePlan.map((l) => ({
    label: l.swapInfo.label ?? "unknown",
    percent: l.percent ?? 0,
    ammKey: l.swapInfo.ammKey,
  }));

  return {
    inAmountRaw: body.inAmount,
    outAmountRaw: body.outAmount,
    otherAmountThresholdRaw: body.otherAmountThreshold,
    priceImpactPct: body.priceImpactPct != null ? Number(body.priceImpactPct) : null,
    legs,
    router: "router" in body ? body.router ?? null : null,
    engine: params.engine,
    quoteAt: Date.now(),
    slippageBps: params.slippageBps,
  };
}
