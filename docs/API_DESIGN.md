# API_DESIGN — internal API surface

Base: same-origin Route Handlers under `/api`. All responses:
`{ ok: true, data }` or `{ ok: false, error: { code, message, details? } }`.
Provenance is embedded per datum inside `data`, never a top-level field.
Errors: 400 invalid input · 404 not found · 413 body too large · 415 non-JSON
mutation · 429 inbound rate limit · 502 upstream failure.

Every response is `cache-control: no-store` (provider readings are point-in-time).
Mutations require `content-type: application/json` and a body ≤256KB; raw
upstream error strings are omitted from `details` in production.

## GET /api/search?q={query}

Token lookup by symbol or name for the landing field and ⌘K palette.

```
data: { tokens: TokenSearchResult[] }   // ≤8 canonical mints: address, symbol, name, icon?, usdPrice?, liquidityUsd?
```
- Query is trimmed and bounded 1–64 characters; blank or overlong ⇒ 400 `invalid_query`.
- Rows are filtered to canonical 32-byte base58 mints, deduped, and capped at 8;
  malformed upstream rows are dropped rather than linked.
- Cached 2 minutes per lowercase query. Upstream failure ⇒ 502 `search_unavailable`
  (the client tells the reader to paste a mint instead).

## GET /api/mint/{address}

Onchain verification + token identity.

```
data: { mint: MintVerification, token: TokenIdentity | null,
        referencePrice: ReferencePrice | null }
```
- One Jupiter token search serves identity and, while fresh (≤10s), the
  reference price (it carries the Price v3 value and block; `endpoint` says
  which was read). CoinGecko info is read only when Jupiter knows nothing.
- 404 if mint not found on chain (`not_found`).
- Solana adapter: Helius RPC when `HELIUS_API_KEY` set, else public RPC (throttled).
- Jupiter token search merged as `token` (metadata/organic score).

## GET /api/market/{address}

CoinGecko onchain market quality.

```
data: { market: MarketQuality,
        token: { honeypot, gtScore, coingeckoId, provenance } | null,
        concentration: Concentration | null, concentrationNote: string | null }
```
- Always reads CoinGecko token info (`/tokens/{mint}/info`, cached 10m): the
  honeypot flag and GT score come back as `token`. The identity route leaves
  this read here so the asset header never waits on the keyless mirror.
- `?ohlcv=1` includes volatility stats (one extra OHLCV call, cached 10m).
- `?holders=1` adds CoinGecko holder data: labelled top holders (Analyst), else
  the top-10 distribution share from token info (any plan) as basis
  `coingecko-distribution`; `concentrationNote` explains a gap.
- With no CoinGecko key: keyless GeckoTerminal mirror when available; else
  `market.dataGaps` carries an explicit reason (e.g. `pool-discovery-unavailable`)
  and provenance explains — the calculator still works on the Jupiter lane alone.
  Possible gaps: `pool-discovery-unavailable`, `pool-list-truncated-to-first-page`,
  `no-pool-for-ohlcv`.
- `503 rate_limited` (with `retryAfterS` and `Retry-After`) when the keyless mirror's
  per-minute budget is spent and no recent read is cached; the page retries on its own.

## GET /api/holders/{address}

```
data: { concentration: Concentration | null, note: string | null }
```
Account-level only: CoinGecko top_holders (Analyst) → onchain
`getTokenLargestAccounts` (Helius or `SOLANA_RPC_URL`; public RPCs refuse it, so it
is not attempted keyless). If both are unavailable ⇒ `concentration: null` + a
`note` explaining why; the distribution share arrives with `/api/market`.

## POST /api/quote

One quote — a standalone, programmatic single-point quote at any size. (The UI drives
`/api/ladder` for the full ladder.)

```json
{ "collateralMint": "…", "debtMint": "…", "sizeUsd": 25000,
  "slippageBps": 50, "engine": "onchain-dex" | "aggregated-rfq" }
```
```
data: { row: QuoteRow (status quoted|failed|no_route), referencePrices: [collateral, debt] }
```
- Validates mints against the chain before quoting (cheap cached check).
- Server converts `sizeUsd → inputRaw` using current reference price (CALCULATIONS §3).

## POST /api/ladder  (NDJSON stream)

The request body **is the flat `Scenario`** (CALCULATIONS §4 client contract),
validated by `ScenarioSchema`, which normalizes sizes ascending and lanes to
onchain DEX then aggregated:

```json
{ "collateralMint": "…", "debtMint": "…", "exposureUsd": 50000,
  "impactConstraintPct": 5, "ladderUsd": [100, 1000, 10000],
  "slippageBps": 50, "engines": ["onchain-dex"],
  "context": { "token": null, "market": null, "concentration": null } }
```

`context` is optional: the token, market and holder context the page already
holds (`LadderContextSchema`, the shapes a stored reading uses). The reading is
assembled from it, so it agrees with the page beside it and spends no extra
keyless reads; whatever is absent, null or malformed is read server-side.
Quotes and reference prices are always the server's own.

Response: `application/x-ndjson`, one JSON event per line, in order:
`{type:"mints", collateral, debt}` → `{type:"meta", startedAt, sizes, engines}` →
`{type:"price", collateral, debt}` → `{type:"row", row: QuoteRow}` (one per quoted
size, ascending, per lane) → `{type:"capacity", capacity: CapacityResult}` (emitted
once after the first pass, and again after cliff refinement) →
`{type:"report", id, report: AnalysisReport}`: the run assembles and stores its own
reading from its own quotes and the reference prices it sized them with (context
the request lacks is read while the quotes run). A fatal error emits
`{type:"error", code, message}` and no report; a stopped run emits none either.
- Sequential execution honoring Jupiter rate limits; client abort ⇒ server aborts.
- Aborts after 3 consecutive non-route quote failures.
- Rows stream as computed: UI never waits for the whole ladder.

## POST /api/report  ·  GET /api/report?id={id}

The UI only `POST`s when a ladder stream ended before its `report` event (cut
short), assembling a reading from the rows that landed. `POST` builds and persists
a report server-side: mint/debt decimals and reference
prices are re-verified; token/market/concentration are re-assembled from the same
cached reads — and reported absent (never replaced with client copies) if a re-fetch
throws. `GET` fetches the in-memory report (TTL 1h, `REPORT_TTL_MS`) for share links;
404 after expiry, when the UI offers a re-run from the URL-encoded scenario.

## Rate limiting (this server's own, inbound)

Per-IP token bucket: burst 45, refill ~0.9/s (≈54 req/min steady); the ladder
endpoint additionally allows 2 concurrent runs per IP, and concurrent runs beyond
that get a `429` with `Retry-After`. Protects our upstream quotas (CoinGecko 500
RPM, Jupiter 1 rps) from burst users.

## Upstream rate-limit policy (outbound)

| Provider | Limit (free/hackathon) | Policy |
|---|---|---|
| CoinGecko Analyst | 500 RPM | Token bucket capped conservatively at 4 rps; honor 429 `Retry-After`; 2 retries |
| CoinGecko Demo | 30 RPM | Token bucket 24/min steady with burst 24; honor 429 `Retry-After`; 2 retries. Top holders are Analyst-only, so the Demo tier skips that endpoint instead of spending a request on a 401; Helius/RPC supplies account-level holders |
| CoinGecko keyless mirror | 10 RPM | Sliding window of 9/min, bursts allowed (a page's reads go out together); a read more than 6s from a slot is refused with `rate_limited` + `Retry-After`; a 429 is not retried — the mirror cools down 30s; reads are served stale (with their own retrieval time) for up to 15 min when a refetch is refused |
| Jupiter free key | 1 RPS / 60 RPM | Honor `x-ratelimit-reset`; pacing ≥1.05s between quotes; 2 retries |
| Jupiter keyless | 0.5 RPS | Pacing ≥2.1s |
| Helius free | 10 RPC rps / 2 DAS rps | Bucket; never call getProgramAccounts |
| Public RPC | per-method burst limits | 2s min spacing + exponential backoff (observed 429s) |
