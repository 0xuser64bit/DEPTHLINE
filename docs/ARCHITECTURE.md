# ARCHITECTURE — DEPTHLINE

## 1. Stack — zero-cost deploy, correctness first

| Layer | Choice | Rationale |
|---|---|---|
| Framework | Next.js (App Router, TS) | Server Route Handlers keep keys off the client; streaming UI for the quote ladder |
| Styling | Tailwind CSS v4 | Fast, precise; custom design tokens (see `src/app/globals.css`) |
| Type | Archivo (variable width axis) + Geist Mono | One family across titles, reading and chart italics; mono only for addresses and formulas |
| Validation | Zod | Runtime validation of all provider responses + user input |
| Solana | No web3 SDK — plain fetch to JSON-RPC + `@scure/base` for address checks | Read-only needs are tiny; avoids bundling web3.js; works on Workers |
| Charts | Hand-rolled SVG components | Full design control, no 100KB chart dep, no decorative charts |
| Testing | Vitest + Playwright | Unit tests for calc engine + adapters; browser journeys against recorded providers |
| Deploy | Vercel (production, GitHub auto-deploy); Cloudflare Workers via `@opennextjs/cloudflare` supported | Zero server management; keys stay in project env, never the bundle |
| State | React state + URL params | No DB; stateless analysis; shareable via URL |

Deliberately minimal dependencies: `next`, `react`, `react-dom`, `tailwindcss`,
`zod`, `@scure/base`, `vitest` (+ `@opennextjs/cloudflare`, `wrangler` for deploy).

## 2. Topology

```
Browser (React UI, no secrets)
   │  fetch (same-origin)
   ▼
Next.js Route Handlers (server)
   ├── /api/search?q=             — token lookup by symbol/name (canonical mints only)
   ├── /api/mint/[address]        — verify mint (RPC) + token metadata
   ├── /api/market/[address]      — CoinGecko token + pools (+OHLCV)
   ├── /api/holders/[address]     — Helius/RPC top accounts (or CG top_holders)
   ├── /api/quote                 — one quote (engine, mint, debt, size)
   ├── /api/ladder (streaming)    — full ladder run, NDJSON progress stream
   └── /api/report                — POST build/persist report; GET ?id={id} fetch it
   │
   ▼
src/lib/providers/*  (typed adapters, Zod-validated, cached, rate-limited)
   ├── coingecko.ts  (Analyst key | keyless GeckoTerminal fallback)
   ├── jupiter.ts    (free key | keyless; x-ratelimit aware)
   └── solana.ts     (Helius RPC | public RPC fallback, throttled)
   │
   ▼
src/lib/calc/*  (pure functions per CALCULATIONS.md — no I/O, unit-tested)
src/lib/cache.ts (in-memory TTL value cache; no cross-request promise sharing)
src/lib/rate.ts  (per-provider token-bucket limiter and inbound ladder slots)
```

## 3. Provider adapter contract

Adapters expose typed domain operations and normalize upstream shapes into internal
types (DATA_MODEL.md) before any calculation sees them. Provenance — source, endpoint,
retrieval time, plan tier — is embedded in (or reproducible from) the returned objects.
Zod parses every provider response; a failed parse is a provider failure, never a
silent coercion.

Engines: Jupiter exposes one `quote(params)` operation. `engine: "onchain-dex"`
dispatches to `/swap/v2/build` (Metis DEX routing), while
`engine: "aggregated-rfq"` dispatches to `/swap/v2/order` (including RFQ). The
order response's `router` field is surfaced (for example, `jupiterz`) so RFQ stays
visibly distinct from pool liquidity.

Jupiter also exposes `searchTokens(query)` for the landing field and command
palette. Search results are filtered to canonical mints and deduped server-side,
and a match seeds the token-metadata cache so opening it does not spend another
gated Jupiter read. The client debounces and aborts lookups; a full valid mint
bypasses search entirely.

## 4. Ladder execution (server-side, streamed)

`/api/ladder` runs sizes sequentially (Jupiter free key ≈ 1 rps), with provider
pacing, bounded retries, and client cancellation. It streams NDJSON events as work
lands: `mints`, `meta`, `price`, `row`, `capacity`, and finally `report` — the run
assembles the reading from its own quotes and prices, so the verdict, chart and table
describe the same numbers and no second request is needed. Fatal failures emit
`error`. The UI renders each row as it arrives instead of waiting for the complete
ladder. Sizes are normalized to ascending order at the server boundary and lanes
run onchain DEX first, then aggregated. It aborts after three consecutive provider
failures (local sizing failures and no-route answers reset the counter) and may
emit a second capacity event after bounded cliff refinement.

## 5. Caching

| Data | TTL | Why |
|---|---|---|
| Mint verification | 1 min | Fresh enough for display while limiting repeat RPC reads |
| Jupiter token search | 2 min | Keeps keystroke lookups off the quote gate |
| Jupiter token metadata | 10 min |
| CoinGecko token snapshot and pools | 60 s |
| Price v3 reference | 10 s | Shortfall math depends on it |
| OHLCV | 10 min | Historical |
| Holder snapshot | 10 min on success; 2 min on failure | Expensive and slowly changing; failures are briefly negative-cached |
| Quotes | 0 (no cache) | Snapshots must be fresh |

CoinGecko reads are kept 15 minutes past their TTL and served, with their original
retrieval time in the provenance, when a refetch is refused or fails (stale-if-error).

The cache stores resolved values and deliberately does not share in-flight promises
across requests because workerd forbids resolving a promise created in another
request context. It is in-memory per isolate; on Cloudflare an isolate may be
short-lived, which is acceptable because the cache is an optimization rather than a
correctness dependency.

## 6. Report artifacts

Analysis state serializes to a single `AnalysisReport` object (DATA_MODEL.md).
The ladder stream ends with the assembled, persisted report and its ID;
`POST /api/report` does the same from client-held rows when a stream was cut short;
`GET /api/report?id={id}` returns the server-computed report while its in-memory
entry remains valid. Exports provide self-contained JSON, a printable assessment,
and the raw ladder as CSV. The preferred share link places the complete report in a
compressed URL fragment that is never sent to the server; the ID route is a fallback.
A finished run writes the same fragment into its own history entry, so Back, Forward
and reload reopen the reading rather than a blank question.

## 7. Why no database

No accounts in v1; reports are ephemeral; stateless by design. The in-memory,
TTL'd store covers share links within a session. Post-hackathon: D1/KV or Supabase
when accounts exist.

## 8. Error philosophy

Every failure surfaces as a typed, human-readable state (CALCULATIONS.md §8). No fake
success: a partial ladder says which sizes landed and which failed; a down provider
degrades its section with an explicit "unavailable" reason. The report stays useful —
and stays honest.
