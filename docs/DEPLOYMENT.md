# Deployment

## Production: Vercel

The live product runs on Vercel (project `depthline`, team `init-0ne`), connected to
`github.com/0xuser64bit/DEPTHLINE`:

- **Every push to `main` builds and promotes to production automatically.** Pull requests and
  other branches get preview deployments (previews carry Vercel Authentication).
- Production alias: `https://depthline-delta.vercel.app` (a custom domain can be added in the
  project settings; set `NEXT_PUBLIC_SITE_URL` when it is, so canonical/OG/robots URLs follow).
- Manual deploy: `vercel --prod` from the repo root (project is linked in `.vercel/`, ignored by git).

### Environment

Everything is optional; the app runs keyless at reduced capability. Set variables in the Vercel
project (Settings → Environment Variables), never in the repo:

| Variable | Unlocks |
|---|---|
| `COINGECKO_API_KEY` (+ `COINGECKO_API_TIER=demo` for a free `CG-` Demo key) | Keyed pools/info/OHLCV with higher quotas; Analyst keys add labelled top holders |
| `JUPITER_API_KEY` | 2× quote rate (1 rps vs 0.5) — the ladder runs ~2× faster |
| `HELIUS_API_KEY` | Reliable mint verification + onchain top-20 holder accounts |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin when using a custom domain |
| `REPORT_TTL_MS` | Share-report lifetime (default 1h) |

### Runtime notes

| Concern | Behavior |
|---|---|
| Functions | Node.js runtime; route `maxDuration` 120s for the streaming ladder (platform cap 300s) |
| State | Stateless. In-memory provider cache + report store are per instance; a `?report=` link may miss on another instance, which is why share links prefer the self-contained URL fragment |
| Egress | Public Solana RPC permits datacenter egress; the official RPC fallback engages on 403s |
| Quotas | Budgets enforced in `src/lib/rate.ts`; inbound per-IP limits in the same module |
| Secrets | Only server code reads env (`src/lib/env.ts`, `server-only`); nothing reaches the client bundle |

## Alternative: Cloudflare Workers

Free plan (100k requests/day). Routes are I/O-bound.

```bash
wrangler login
wrangler secret put COINGECKO_API_KEY   # optional; same three provider keys
pnpm deploy:cf                         # = opennextjs-cloudflare build && wrangler deploy
pnpm preview:cf                        # local workerd preview
```

Worker URL: `https://depthline.<account>.workers.dev`.

## Local production check

```bash
pnpm build && pnpm start   # real production build, no dev overhead
BASE=http://localhost:3000 ./scripts/e2e-smoke.sh
```

## Cost reality

CoinGecko Analyst ($129/mo) is the only paid input — for holder labels + deep history. Without it
the tool still runs (quotes, pools, verification), with holders marked unavailable. That
degradation is designed, not accidental.
