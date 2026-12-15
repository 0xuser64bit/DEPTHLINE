import "server-only";

/**
 * Server-side environment access. The only module allowed to read process.env —
 * imported exclusively by server code so no key can reach a client bundle.
 */
const bool = (v: string | undefined) => v === "1" || v === "true";

/**
 * Canonical public origin for metadata, robots and sitemap. Explicit value
 * wins; otherwise Vercel's stable production domain, then this deployment,
 * then local development.
 */
function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) {
    // Accept "example.com" as well as a full URL; metadataBase needs an origin.
    const withScheme = /^https?:\/\//i.test(explicit) ? explicit : `https://${explicit}`;
    try {
      return new URL(withScheme).origin;
    } catch {
      /* malformed override — fall through to the platform default */
    }
  }
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  siteUrl: resolveSiteUrl(),
  /** Which edge sets the forwarding headers (each platform strips client copies of its own). */
  isVercel: Boolean(process.env.VERCEL),

  coingeckoKey: process.env.COINGECKO_API_KEY ?? "",
  coingeckoApiTier: process.env.COINGECKO_API_TIER ?? "",
  jupiterKey: process.env.JUPITER_API_KEY ?? "",
  heliusKey: process.env.HELIUS_API_KEY ?? "",
  solanaRpcUrl: process.env.SOLANA_RPC_URL ?? "",

  jupiterBaseUrl: process.env.JUPITER_BASE_URL ?? "https://api.jup.ag",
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
