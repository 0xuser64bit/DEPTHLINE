import "server-only";

/**
 * Server-side environment access. The only module allowed to read process.env —
 * imported exclusively by server code so no key can reach a client bundle.
 */
const bool = (v: string | undefined) => v === "1" || v === "true";

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",

  coingeckoKey: process.env.COINGECKO_API_KEY ?? "",
  coingeckoApiTier: process.env.COINGECKO_API_TIER ?? "",
  jupiterKey: process.env.JUPITER_API_KEY ?? "",
  heliusKey: process.env.HELIUS_API_KEY ?? "",
  solanaRpcUrl: process.env.SOLANA_RPC_URL ?? "",

  jupiterBaseUrl: process.env.JUPITER_BASE_URL ?? "https://api.jup.ag",
  coingeckoBaseUrl: process.env.COINGECKO_BASE_URL ?? "https://api.coingecko.com/api/v3",
  geckoTerminalBaseUrl: process.env.GECKOTERMINAL_BASE_URL ?? "https://api.geckoterminal.com/api/v2",
  // publicnode permits datacenter egress; the official public RPC blocks cloud
  // providers (403) — order matters for Workers deployments
  publicRpcUrl: process.env.PUBLIC_RPC_URL ?? "https://solana-rpc.publicnode.com",
  publicRpcUrlFallback: process.env.PUBLIC_RPC_URL_FALLBACK ?? "https://api.mainnet-beta.solana.com",

  logProviderCalls: bool(process.env.LOG_PROVIDER_CALLS),
  // NaN-proof: a garbage REPORT_TTL_MS previously produced NaN expiry
  // timestamps whose entries never expired.
  reportTtlMs: (() => {
    const n = Number(process.env.REPORT_TTL_MS ?? 3_600_000);
    return Number.isFinite(n) && n > 0 ? n : 3_600_000;
  })(),
} as const;

/** Jupiter plan label for provenance records: actual key presence, never assumed. */
export function jupiterPlanLabel(): "free-key" | "keyless" {
  return env.jupiterKey ? "free-key" : "keyless";
}

export function providerStatus() {
  return {
    coingecko: env.coingeckoKey ? "key" : "keyless-mirror",
    jupiter: env.jupiterKey ? "free-key" : "keyless",
    solana: env.heliusKey ? "helius" : "public-rpc",
  };
}
