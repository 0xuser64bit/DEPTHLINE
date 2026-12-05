# Deployment — free tier only

Target: Cloudflare Workers via `@opennextjs/cloudflare` (free plan: 100k requests/day,
10ms CPU/req on the free tier — our routes are I/O-bound and well inside this).

## One-time setup

1. `wrangler login`
2. Set secrets (all optional — app runs keyless at reduced capability):

```bash
wrangler secret put COINGECKO_API_KEY   # hackathon Analyst key (official form)
wrangler secret put JUPITER_API_KEY     # free key: developers.jup.ag
wrangler secret put HELIUS_API_KEY      # free key: dashboard.helius.dev
```

3. Deploy:

```bash
pnpm deploy:cf     # = opennextjs-cloudflare build && wrangler deploy
```

Worker URL: `https://depthline.<account>.workers.dev` (free subdomain, no purchase).

## Local preview (production build)

```bash
pnpm preview:cf    # opennextjs-cloudflare build && wrangler dev
```

Verified behaviors on workerd (local preview):
- landing 200 in ~180ms
- full e2e acceptance (`scripts/e2e-smoke.sh`) passes
- keyless RPC egress failover engages when an endpoint blocks datacenter IPs

## Runtime notes

| Concern | Behavior |
|---|---|
| Secrets | Worker secrets only; never in the client bundle (`src/lib/env.ts` is server-only) |
| Egress | Keyless Solana RPC defaults to `solana-rpc.publicnode.com` (permits datacenter egress), failing over to the official public RPC; Helius is the production path |
| State | Stateless; the in-memory report store resets per isolate (share links are session-scoped) |
| Quotas | CoinGecko Analyst 500k calls/mo; Jupiter free 1 rps; Helius free 1M credits — budgets enforced in `src/lib/rate.ts` |
| Limits | Free-tier CPU 10ms/req: satisfied (no CPU-heavy loops; quote pacing is awaited I/O) |

## Post-hackathon cost reality

CoinGecko Analyst ($129/mo) is the only paid input needed for holders + deep history. Without
it, the tool still runs fully (quotes, pools, verification) with holders marked unavailable —
the honest degradation the product is designed around.
