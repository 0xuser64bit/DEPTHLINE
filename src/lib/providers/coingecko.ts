/**
 * CoinGecko adapter.
 *
 * Auth paths (verified against docs, Dec 2026):
 *  - Demo keys    → api.coingecko.com/api/v3/onchain/... + x-cg-demo-api-key
 *  - Analyst+ keys→ pro-api.coingecko.com/api/v3/onchain/... + x-cg-pro-api-key
 *  - No key       → keyless GeckoTerminal mirror (api.geckoterminal.com/api/v2)
 *                   Same JSON:API shapes, paths without the /onchain prefix,
 *                   ~30 rpm, and NO holders/OHLCV-history endpoints.
 *
 * CoinGecko Onchain network id for Solana is "solana" (GeckoTerminal ids).
 */
import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import type { HolderAccount, OhlcvCandle, PoolSummary, Provenance } from "@/lib/types";

export type { OhlcvCandle };
import { CgOhlcv, CgTokenData, CgTokenPools, CgTopHolders } from "@/lib/schemas";
import { acquireWait } from "@/lib/rate";
import { cachedWithMeta } from "@/lib/cache";
import { Gate } from "./gate";
import { ProviderError, fetchJson } from "./http";

const keylessGate = new Gate(2100);

const NETWORK = "solana";

type Tier = "analyst" | "demo" | "keyless";

function tier(): Tier {
  if (!env.coingeckoKey) return "keyless";
  return env.coingeckoApiTier === "demo" ? "demo" : "analyst";
}

function baseUrl(t: Tier): string {
  if (t === "analyst") return "https://pro-api.coingecko.com/api/v3";
  if (t === "demo") return "https://api.coingecko.com/api/v3";
  return env.geckoTerminalBaseUrl;
}

function headers(t: Tier): Record<string, string> {
  if (t === "analyst") return { "x-cg-pro-api-key": env.coingeckoKey };
  if (t === "demo") return { "x-cg-demo-api-key": env.coingeckoKey };
  return {};
}

/** CG onchain paths are /onchain/...; GT mirror omits the prefix. */
function path(t: Tier, p: string): string {
  const b = baseUrl(t);
  return t === "keyless" ? `${b}${p.replace("/onchain", "")}` : `${b}${p}`;
}

function provenance(t: Tier, endpoint: string, retrievedAt: number = Date.now()): Provenance {
  return {
    kind: "coingecko",
    endpoint,
    plan: t === "keyless" ? "keyless-mirror" : t,
    retrievedAt,
  };
}

async function get<T extends z.ZodTypeAny>(
  endpoint: string,
  schema: T,
  ttlMs: number,
): Promise<{ data: z.output<T>; retrievedAt: number } | null> {
  const t = tier();
  const url = path(t, endpoint);
  const budget = t === "keyless" ? "coingecko-mirror" : "coingecko";
  const label = `coingecko:${endpoint}`;

  const hit = await cachedWithMeta<z.output<T> | null>(`cg:${t}:${endpoint}`, ttlMs, async () => {
    await acquireWait(budget);
    const run = () =>
      fetchJson(url, schema, {
        label,
        ok404AsNull: true,
        init: { headers: { accept: "application/json", ...headers(t) } },
      });
    // keyless mirror needs serialization; keyed API is fast enough to share the gate too
    const { data } = t === "keyless" ? await keylessGate.run(run) : await run();
    if (data === null) {
      log.info("cg 404", { endpoint });
    }
    return data;
  });
  return hit.value === null ? null : { data: hit.value, retrievedAt: hit.retrievedAt };
}

// ---- normalized operations --------------------------------------------------

export interface CgTokenSnapshot {
  address: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  reserveUsd: number | null;
  fdvUsd: number | null;
  volumeUsd24h: number | null;
  coingeckoId: string | null;
  gtScore: number | null;
  honeypot: boolean | null;
  provenance: Provenance;
}

export async function tokenSnapshot(mint: string): Promise<CgTokenSnapshot | null> {
  const t = tier();
  const res = await get(`/onchain/networks/${NETWORK}/tokens/${mint}`, CgTokenData, 60_000);
  if (!res) return null;
  const a = res.data.data.attributes;
  return {
    address: a.address,
    name: a.name,
    symbol: a.symbol,
    priceUsd: a.price_usd ?? null,
    reserveUsd: a.total_reserve_in_usd ?? null,
    fdvUsd: a.fdv_usd ?? null,
    volumeUsd24h: a.volume_usd?.h24 ?? null,
    coingeckoId: a.coingecko_coin_id ?? null,
    gtScore: a.gt_score ?? null,
    honeypot: a.is_honeypot ?? null,
    provenance: provenance(t, `/onchain/networks/${NETWORK}/tokens/{mint}`, res.retrievedAt),
  };
}

export async function tokenPools(mint: string): Promise<PoolSummary[] | null> {
  const t = tier();
  const res = await get(
    `/onchain/networks/${NETWORK}/tokens/${mint}/pools?page=1`,
    CgTokenPools,
    60_000,
  );
  if (!res) return null;
  return res.data.data.map((p) => {
    const rel = p.relationships;
    // CG pools payload does not carry explicit base/quote mints here; we mark
    // the token's own mint as base and leave quote unknown unless included.
    return {
      address: p.attributes.address,
      dex: rel?.dex?.data?.id ?? "unknown",
      baseMint: mint,
      quoteMint: "unknown",
      reserveUsd: p.attributes.reserve_in_usd ?? 0,
      volumeUsd24h: p.attributes.volume_usd?.h24 ?? 0,
      priceUsd: p.attributes.base_token_price_usd ?? 0,
      createdAt: p.attributes.pool_created_at ? Date.parse(p.attributes.pool_created_at) : undefined,
      provenance: provenance(t, `/onchain/networks/${NETWORK}/tokens/{mint}/pools`, res.retrievedAt),
    } satisfies PoolSummary;
  });
}

export async function poolOhlcv(
  poolAddress: string,
  timeframe: "day" | "hour" = "day",
  aggregate = "1",
): Promise<OhlcvCandle[] | null> {
  const res = await get(
    `/onchain/networks/${NETWORK}/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=90&currency=usd`,
    CgOhlcv,
    600_000,
  );
  if (!res) return null;
  const list = res.data.data.attributes.ohlcv_list;
  return list
    .map((row) => {
      const [t, o, h, l, c, v] = row.map((x) => (typeof x === "string" ? Number(x) : x));
      return { t: t * 1000, o, h, l, c, v };
    })
    .filter((c) => Number.isFinite(c.h) && Number.isFinite(c.l) && c.h > 0 && c.l >= 0);
}

/**
 * Top holders — Analyst+ ONLY (401 on demo/keyless ⇒ documented degradation).
 * `wallet_tag` labels known entities; account ≠ beneficial owner.
 */
export async function topHolders(
  mint: string,
): Promise<{ accounts: HolderAccount[]; retrievedAt: number } | null> {
  const t = tier();
  if (t === "keyless") return null; // GT mirror has no holders endpoint
  try {
    const res = await get(
      `/onchain/networks/${NETWORK}/tokens/${mint}/top_holders`,
      CgTopHolders,
      600_000,
    );
    if (!res) return null;
    return {
      retrievedAt: res.retrievedAt,
      accounts: res.data.data.map((h) => {
        const balance = typeof h.attributes.balance === "string" ? BigInt(h.attributes.balance) : BigInt(Math.round(Number(h.attributes.balance)));
        return {
          address: h.attributes.owner_address ?? h.attributes.address,
          rawAmount: balance.toString(),
          sharePct: h.attributes.share ?? 0,
          walletTag: h.attributes.wallet_tag ?? undefined,
        };
      }),
    };
  } catch (err) {
    if (err instanceof ProviderError && err.status === 401) {
      log.info("cg holders require Analyst plan — degrading", { mint });
      return null;
    }
    throw err;
  }
}

export { tier as coingeckoTier };
