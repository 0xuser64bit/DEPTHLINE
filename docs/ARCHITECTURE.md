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
types (DATA_MODEL.md) before calculations see them. Provenance—source, endpoint,
retrieval time, and plan tier where applicable—is embedded in the returned domain
objects or is reproducible from them. Zod parses provider responses; a failed parse
is a provider failure rather than silent coercion.

Engines: Jupiter exposes one `quote(params)` operation. `engine: "onchain-dex"`
dispatches to `/swap/v2/build` (Metis DEX routing), while
`engine: "aggregated-rfq"` dispatches to `/swap/v2/order` (including RFQ). The
order response's `router` field is surfaced (for example, `jupiterz`) so RFQ stays
visibly distinct from pool liquidity.

## 4. Ladder execution (server-side, streamed)

`/api/ladder` runs sizes sequentially (Jupiter free key ≈ 1 rps), with provider
pacing, bounded retries, and client cancellation. It streams NDJSON events as work
lands: `mints`, `meta`, `price`, `row`, and `capacity`; fatal failures emit `error`.
The UI renders each row as it arrives instead of waiting for the complete ladder.
It aborts after three consecutive non-route quote failures and may emit a second
capacity event after bounded cliff refinement.

## 5. Caching

| Data | TTL | Why |
|---|---|---|
| Mint verification | 1 min | Fresh enough for display while limiting repeat RPC reads |
| Jupiter token metadata | 10 min |
| CoinGecko token snapshot and pools | 60 s |
| Price v3 reference | 10 s | Shortfall math depends on it |
| OHLCV | 10 min | Historical |
| Holder snapshot | 10 min on success; 2 min on failure | Expensive and slowly changing; failures are briefly negative-cached |
| Quotes | 0 (no cache) | Snapshots must be fresh |

The cache stores resolved values and deliberately does not share in-flight promises
across requests because workerd forbids resolving a promise created in another
request context. It is in-memory per isolate; on Cloudflare an isolate may be
short-lived, which is acceptable because the cache is an optimization rather than a
correctness dependency.

## 6. Report artifacts

Analysis state serializes to a single `AnalysisReport` object (DATA_MODEL.md).
`POST /api/report` server-assembles and persists a report and returns its ID;
`GET /api/report?id={id}` returns the server-computed report while its in-memory
entry remains valid. Exports provide self-contained JSON, a printable assessment,
and the raw ladder as CSV. The preferred share link places the complete report in a
compressed URL fragment that is never sent to the server; the ID route is a fallback.

## 7. Why not a database

No user accounts in v1; reports are ephemeral; the brief prefers stateless. In-memory
report store with TTL covers share-links during a session. Post-hackathon: D1/KV or
Supabase when accounts exist.

## 8. Error philosophy

Every failure surfaces as a typed, human-readable state (see CALCULATIONS.md §8).
No fake success: if the ladder partially completes, the report says
which sizes are observed vs failed; if a provider is down, sections degrade with
explicit "unavailable" reasons — the report is still valuable and still honest.
