# Architecture — DEPTHLINE

## 1. Stack

| Layer | Choice | Rationale |
|---|---|---|
| Framework | Next.js 16 (App Router, TypeScript) | Server Route Handlers keep keys off the client; streaming UI for the quote ladder |
| Styling | Tailwind CSS v4 | Custom design tokens (see `src/app/globals.css`); no component library |
| Type | Archivo (variable width axis) + Geist Mono | One family across titles, reading and chart italics; mono only for addresses and formulas |
| Validation | Zod | Runtime validation of all provider responses + user input |
| Solana | No web3 SDK — plain fetch to JSON-RPC + `@scure/base` for address checks | Read-only needs are tiny; avoids bundling web3.js; works on Workers |
| Charts | Hand-rolled SVG components | Full design control, no chart dependency |
| Testing | Vitest + Playwright | Unit tests for calc engine + adapters; browser journeys against recorded providers |
| Deploy | Vercel (production, GitHub auto-deploy); Cloudflare Workers via `@opennextjs/cloudflare` supported | Zero server management; keys stay in project env, never the bundle |
| State | React state + URL params | No DB; stateless analysis; shareable via URL |

Runtime dependencies: `next`, `react`, `react-dom`, `zod`, `@scure/base`, `server-only`.
Tooling: `typescript`, `eslint`, `tailwindcss`, `@tailwindcss/turbopack`, `vitest`,
`@playwright/test`, `@opennextjs/cloudflare`, `wrangler`.

## 2. Topology

```
Browser (React UI, no secrets)
   │  fetch (same-origin)
   ▼
Next.js Route Handlers (server)
   ├── /api/search?q=             — token lookup by symbol/name (canonical mints only)
   ├── /api/mint/[address]        — verify mint (RPC) + token metadata + display reference price
   ├── /api/market/[address]      — CoinGecko token info + pools (+OHLCV, holders)
   ├── /api/holders/[address]     — account-level holders (CoinGecko Analyst → Helius/private RPC)
   ├── /api/quote                 — one quote (engine, mints, size, slippage)
   ├── /api/ladder (streaming)    — full ladder run, NDJSON progress stream ending in a report
   └── /api/report                — POST build/persist report; GET ?id={id} fetch it
   │
   ▼
src/lib/providers/*  (typed adapters, Zod-validated, cached, rate-limited)
   ├── coingecko.ts  (Analyst/Demo key | keyless GeckoTerminal mirror)
   ├── jupiter.ts    (free key | keyless; rate-header aware)
   └── solana.ts     (Helius / explicit RPC | public RPC fallback, throttled)
   │
   ▼
src/lib/calc/*  (pure functions per CALCULATIONS.md — no I/O, unit-tested)
src/lib/analysis/* (orchestration: identity, market, concentration, ladder, report)
src/lib/cache.ts (in-memory TTL value cache; no cross-request promise sharing)
src/lib/rate.ts  (per-provider pacing/budgets and inbound per-IP limits)
```

The full route contract is in [API.md](API.md).

## 3. Provider adapter contract

Adapters expose typed domain operations and normalize upstream shapes into internal types
(`src/lib/types.ts`, validated by `src/lib/schemas.ts`) before any calculation sees them.
Provenance — source, endpoint, retrieval time, plan tier — is embedded in (or reproducible from)
the returned objects. Zod parses every provider response; a failed parse is a provider failure,
never a silent coercion.

Engines: Jupiter exposes one `quote(params)` operation. `engine: "onchain-dex"` dispatches to
`/swap/v2/build` (Metis DEX routing), while `engine: "aggregated-rfq"` dispatches to
`/swap/v2/order` (including RFQ). The order response's `router` field is surfaced (for example,
`jupiterz`) so RFQ stays visibly distinct from pool liquidity.

Jupiter also exposes `searchTokens(query)` for the landing field and command palette. Search results
are filtered to canonical mints and deduped server-side, and a match seeds the token-metadata cache
so opening it does not spend another gated Jupiter read. The client debounces and aborts lookups; a
full valid mint bypasses search entirely.

CoinGecko has three access paths: Analyst/Pro keyed (`pro-api.coingecko.com`), Demo keyed
(`api.coingecko.com`), and a keyless GeckoTerminal mirror (`api.geckoterminal.com/api/v2`) with the
same JSON:API shapes. The Analyst-only `top_holders` endpoint is skipped on Demo/keyless tiers.
Missing or failed reads become explicit data gaps rather than estimated values.

Solana uses two read paths: `getAccountInfo` (`jsonParsed`) for mint verification/account
classification, and `getTokenLargestAccounts` + `getTokenSupply` for holder snapshots when a Helius
key or explicit `SOLANA_RPC_URL` is present (public RPCs refuse the largest-accounts method).

## 4. Ladder execution (server-side, streamed)

`/api/ladder` runs sizes ascending, each size on every enabled lane (onchain DEX first, then
aggregated), with provider pacing, bounded retries, and client cancellation. It streams NDJSON
events as work lands: `mints`, `meta`, `price`, `row`, `capacity`, and finally `report` — the run
assembles the reading from its own quotes and prices, so the verdict, chart and table describe the
same numbers and no second request is needed. Fatal failures emit `error`. The UI renders each row
as it arrives instead of waiting for the complete ladder.

The run aborts after three consecutive provider failures; local sizing failures and no-route answers
reset the counter. After the first pass it may emit a second `capacity` event after bounded cliff
refinement (up to 3 geometric bisection sizes between the last passing size and the first failing
quoted size, on the cliff row's lane). Refined rows are ordinary `QuoteRow`s.

## 5. Caching

| Data | TTL | Notes |
|---|---|---|
| Solana account / mint verification | 60 s | Fresh enough for display while limiting repeat RPC reads |
| Jupiter token search | 2 min | Keeps keystroke lookups off the quote gate |
| Jupiter token metadata | 10 min | Seeded by search matches |
| Jupiter Price v3 reference | 10 s | Shortfall math depends on it; `displayPrice` may reuse a fresh token-search copy for 10 s |
| CoinGecko pools | 60 s | First page (up to 20 pools) |
| CoinGecko token info | 10 min | Honeypot, GT score, holder distribution |
| CoinGecko OHLCV | 10 min | Historical daily candles |
| CoinGecko top holders | 10 min | Analyst only |
| Solana holder snapshot | 10 min success; 2 min failure | Expensive and slowly changing; failures briefly negative-cached |
| Quotes | 0 (no cache) | Snapshots must be fresh |

CoinGecko reads are kept 15 minutes past their TTL and served, with their original retrieval time in
the provenance, when a refetch is refused or fails (stale-if-error). Cache stores resolved values
and deliberately does not share in-flight promises across requests because workerd forbids resolving
a promise created in another request context. It is in-memory per isolate; an isolate may be
short-lived, which is acceptable because the cache is an optimization rather than a correctness
dependency.

## 6. Report artifacts

Analysis state serializes to a single `AnalysisReport` object. The ladder stream ends with the
assembled, persisted report and its ID; `POST /api/report` does the same from client-held rows when
a stream was cut short; `GET /api/report?id={id}` returns the server-computed report while its
in-memory entry remains valid (TTL `REPORT_TTL_MS`, default 1 hour, max 200 entries). Exports
provide self-contained JSON, a printable assessment, and the raw ladder as CSV. The preferred share
link places the complete report in a compressed URL fragment (`#r1.…`) that is never sent to the
server; the `?report={id}` route is a fallback. A finished run writes the same fragment into its own
history entry, so Back, Forward and reload reopen the reading rather than a blank question.

## 7. Domain model and invariants

Canonical TypeScript shapes live in `src/lib/types.ts`; Zod schemas for API input, share-link
decoding and provider payloads live in `src/lib/schemas.ts`.

- **Provenance** is a discriminated union: `onchain` (source `helius` | `public-rpc`, `retrievedAt`),
  `coingecko` (`endpoint`, `plan`: `analyst` | `demo` | `keyless-mirror` | `public-v3`,
  `retrievedAt`), `jupiter` (`endpoint`, `plan`: `free-key` | `keyless`, `retrievedAt`), `derived`
  (`spec`), `user`, or `unavailable` (`reason`).
- **Mint verification** carries address, existence, program (`spl-token` | `token-2022`), decimals,
  `supplyRaw` (bigint as string), mint/freeze authorities, initialization state, provenance.
- **Market quality** carries deduped `pools` (`PoolSummary`), `totalReserveUsd`, `volumeUsd24h`,
  `volatility` (annualized Parkinson + window/candle count + provenance), optional
  `liquidityStability` (reserved, not populated in the current product), and `dataGaps`.
- **Concentration** carries `accounts` (empty for distribution basis), `top5SharePct`,
  `top10SharePct`, `basis` (`token-accounts` | `coingecko-holders` | `coingecko-distribution`),
  optional `holderCount`, and provenance.
- **Quote rows** carry `sizeUsd`, `engine`, `status` (`quoted` | `failed` | `no_route`), raw
  input/output strings, derived USD values and signed shortfall, separate `apiPriceImpactPct`,
  worst-case output, route legs, `router`, `quoteAt`, and optional error.
- **Capacity** carries the ordered `rows`, `maxObservedPassingUsd`, `cliffIndex`, `uncoveredUsd`,
  and `boundNote`.
- **AnalysisReport** embeds `scenario`, `identity`, `referencePrices`, `marketQuality`,
  `concentration`, `capacity`, `findings`, `verdict`, and `dataCompleteness`.
- **Scenario** carries both mints, `exposureUsd`, `impactConstraintPct`, `ladderUsd` (normalized
  ascending), `slippageBps`, and `engines` (normalized onchain-first).

Invariants:

1. Every displayed reading traces to a `Provenance`; badges render from data, never from hardcoded
   claims.
2. Raw token amounts are strings / `bigint`; conversion to human units happens at the edge, and
   USD-to-raw sizing uses decimal-string arithmetic, not float multiplication.
3. Holder shares are account-level evidence against onchain supply (RPC path via `getTokenSupply`)
   or CoinGecko's reported share/distribution; they are never presented as beneficial-owner shares.
4. Quote rows are never filtered silently — failed/no-route rows remain in `rows`.
5. The scenario is embedded in the report so assumptions travel with the evidence.
6. Untrusted share-link fragments are decoded only after passing `AnalysisReportSchema`.

## 8. Runtime and operations

| Concern | Behavior |
|---|---|
| Functions | Node.js runtime; the streaming ladder route sets `maxDuration = 120` s |
| State | Stateless. Provider cache and report store are in-memory per instance/isolate; self-contained `#r1.` links outlive the store, while `?report=` links can miss on another instance |
| Egress | Public Solana RPC permits datacenter egress; an explicit fallback RPC engages on 403/blocks |
| Quotas | Inbound per-IP limits and outbound provider pacing/budgets live in `src/lib/rate.ts` and per-provider gates |
| Secrets | Only server code reads env (`src/lib/env.ts`, `server-only`); nothing reaches the client bundle |
| Persistence | No database and no accounts by design; reports are ephemeral; adding accounts would introduce a store |

Deployment commands and environment configuration are in the [README](../README.md).

## 9. Why no database

No accounts in current scope; reports are ephemeral; stateless by design. The in-memory, TTL'd
store covers share links within an instance, and self-contained URL fragments cover durable sharing.

## 10. Error philosophy

Every failure surfaces as a typed, human-readable state ([CALCULATIONS.md](CALCULATIONS.md) §8). No
fake success: a partial ladder says which sizes landed and which failed; a down provider degrades its
section with an explicit "unavailable" reason. The report stays useful — and stays honest.
