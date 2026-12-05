# ARCHITECTURE — DEPTHLINE

## 1. Stack (chosen for zero-cost deploy + correctness-first scope)

| Layer | Choice | Rationale |
|---|---|---|
| Framework | Next.js (App Router, TS) | Server Route Handlers keep keys off the client; streaming UI for the quote ladder |
| Styling | Tailwind CSS v4 | Fast, precise; custom design tokens (see `src/app/globals.css`) |
| Type | IBM Plex Sans + Plex Mono | One industrial superfamily, two registers — voice + measurement |
| Validation | Zod | Runtime validation of all provider responses + user input |
| Solana | No web3 SDK — plain fetch to JSON-RPC + `@scure/base` for address checks | Read-only needs are tiny; avoids bundling web3.js; works on Workers |
| Charts | Hand-rolled SVG components | Full design control, no 100KB chart dep, no decorative charts |
| Testing | Vitest | Fast unit tests for calc engine + adapters |
| Deploy | Cloudflare Workers via `@opennextjs/cloudflare` | Free tier (100k req/day), keys as Worker secrets |
| State | React state + URL params | No DB; stateless analysis; shareable via URL |

Dependencies are minimized deliberately: `next`, `react`, `react-dom`, `tailwindcss`,
`zod`, `@scure/base`, `vitest` (+ `@opennextjs/cloudflare`, `wrangler` for deploy).

## 2. Topology

```
Browser (React UI, no secrets)
   │  fetch (same-origin)
   ▼
Next.js Route Handlers (server)
   ├── /api/mint/[address]        — verify mint (RPC) + token metadata
   ├── /api/market/[address]      — CoinGecko token + pools (+OHLCV)
   ├── /api/holders/[address]     — Helius/RPC top accounts (or CG top_holders)
   ├── /api/quote                 — one quote (engine, mint, debt, size)
   └── /api/ladder (streaming)    — full ladder run, NDJSON progress stream
   │
   ▼
src/lib/providers/*  (typed adapters, Zod-validated, cached, rate-limited)
   ├── coingecko.ts  (Analyst key | keyless GeckoTerminal fallback)
   ├── jupiter.ts    (free key | keyless; x-ratelimit aware)
   └── solana.ts     (Helius RPC | public RPC fallback, throttled)
   │
   ▼
src/lib/calc/*  (pure functions per CALCULATIONS.md — no I/O, unit-tested)
src/lib/cache.ts (in-memory TTL cache keyed by endpoint+params; Workers KV optional)
src/lib/rate.ts  (per-provider token-bucket limiter, single-flight dedupe)
```

## 3. Provider adapter contract

Every adapter: `fetch<T>(op) → { data, provenance }` where provenance = source,
endpoint, retrievedAt, plan tier. Adapters normalize upstream shapes into internal
types (DATA_MODEL.md) before any calculation sees them. Zod parse on every response;
a failed parse is a provider failure (never silently coerced).

Engines: the Jupiter adapter exposes `quoteOnchain()` (`/swap/v2/build`, Metis DEX
routing) and `quoteAggregated()` (`/swap/v2/order`, incl. RFQ) as distinct, labeled
methods. `router` field from `/order` is surfaced (e.g. `jupiterz`) so RFQ is always
visibly distinct from pool liquidity.

## 4. Ladder execution (server-side, streamed)

`/api/ladder` runs sizes sequentially (Jupiter free key ≈ 1 rps):
adaptive pacing (honor `x-ratelimit-reset`), per-size retries per CALCULATIONS §8,
and streams NDJSON `{type:"row", size, quote...}` so the UI renders each row as it
lands. A run ≈ 6–14 quotes ⇒ ~15–40s keyless; the stream makes this acceptable UX.
Optional client abort cancels upstream work.

## 5. Caching

| Data | TTL | Why |
|---|---|---|
| Mint verification | 5 min | Immutable-ish (authorities can change but rarely) |
| Token metadata (Jupiter search / CG info) | 10 min |
| Price v3 reference | 10 s | Shortfall math depends on it |
| Pools / token market data | 60 s | Matches CG freshness tier |
| OHLCV | 10 min | Historical |
| Holder snapshot | 10 min | Expensive + slowly-changing |
| Quotes | 0 (no cache) | Snapshots must be fresh; but same-params refetch within a run is deduped |

Cache is in-memory per isolate; on Cloudflare an isolate may be short-lived —
acceptable (cache is an optimization, not a correctness dependency).

## 6. Report artifacts

Analysis state serializes to a single `AnalysisReport` object (DATA_MODEL.md):
`GET /api/report/[id]` returns the server-computed report; the export produces a
self-contained JSON + printable view. Share-link = URL with encoded scenario +
result id (in-memory store with TTL; stateless fallback = client re-render from
encoded JSON in URL hash for long-lived links).

## 7. Why not a database

No user accounts in v1; reports are ephemeral; the brief prefers stateless. In-memory
report store with TTL covers share-links during a session. Post-hackathon: D1/KV or
Supabase when accounts exist.

## 8. Error philosophy

Every failure surfaces as a typed, human-readable state (see Stage 7 cases in
BUILD_PLAN.md). No fake success: if the ladder partially completes, the report says
which sizes are observed vs failed; if a provider is down, sections degrade with
explicit "unavailable" reasons — the report is still valuable and still honest.
