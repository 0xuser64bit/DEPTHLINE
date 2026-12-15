# API — internal HTTP surface

Base: same-origin Route Handlers under `/api`. All responses:

```
{ ok: true, data }
{ ok: false, error: { code, message, details?, ...fields } }
```

Provenance is embedded per datum inside `data`, never a top-level field. Status codes used:
400 invalid input · 404 not found · 413 body too large · 415 non-JSON mutation · 429 inbound rate
limit · 502 upstream failure · 503 temporary upstream rate limit (market route).

Every response is `cache-control: no-store` (provider readings are point-in-time). Mutations require
`content-type: application/json` and a body ≤256 KB, enforced both on `Content-Length` and while
streaming. Raw upstream error strings are omitted from `details` in production.

Route implementations live in `src/app/api/`; request/response validation is in
`src/lib/schemas.ts` and `src/lib/analysis/`.

## GET /api/search?q={query}

Token lookup by symbol or name for the landing field and ⌘K palette.

```
data: { tokens: TokenSearchResult[] }
// ≤8 canonical mints: address, symbol, name, icon?, usdPrice?, liquidityUsd?
```

- Query is trimmed and bounded 1–64 characters; blank or overlong ⇒ 400 `invalid_query`.
- Rows are filtered to canonical 32-byte base58 mints, deduped, and capped at 8; malformed upstream
  rows are dropped rather than linked.
- Cached 2 minutes per lowercase query. Upstream failure ⇒ 502 `search_unavailable` (the client
  tells the reader to paste a mint instead).

## GET /api/mint/{address}

Onchain verification + token identity + display reference price.

```
data: {
  mint: MintVerification,
  token: TokenIdentity | null,
  referencePrice: ReferencePrice | null
}
```

- One Jupiter token search serves identity and, while fresh (≤10 s), the reference price (including
  `endpoint`: `/price/v3` or `/tokens/v2/search`). CoinGecko info is read only when Jupiter knows
  nothing about the mint.
- 400 `invalid_address` if not a canonical Solana address.
- 404 `not_found` if no account exists at the address. 404 `not_a_mint` when the account is a
  wallet, program, token account or other non-mint; `error.kind` and (for token accounts)
  `error.mint` identify it so the UI can link to the held token's mint.
- Solana adapter: Helius RPC when `HELIUS_API_KEY` is set, else throttled public RPC with failover.
- 502 `upstream_unavailable` on verification failure.

## GET /api/market/{address}

CoinGecko onchain market quality.

```
data: {
  market: MarketQuality,
  token: { honeypot, gtScore, coingeckoId, provenance } | null,
  concentration: Concentration | null,
  concentrationNote: string | null
}
```

- Always reads CoinGecko token info (`/tokens/{mint}/info`, cached 10 min): the honeypot flag, GT
  score and CoinGecko id come back as `token`. Identity leaves this read here so the asset header
  never waits on the keyless mirror.
- `?ohlcv=1` includes volatility stats (one extra OHLCV call, cached 10 min).
- `?holders=1` adds CoinGecko holder data: labelled top holders (Analyst), else the top-10
  distribution share from token info (any plan) as basis `coingecko-distribution`;
  `concentrationNote` explains a gap.
- With no CoinGecko key: keyless GeckoTerminal mirror when available; else `market.dataGaps` carries
  an explicit reason and provenance explains — the calculator still works on the Jupiter lane alone.
  Possible gaps: `pool-discovery-unavailable`, `pool-list-truncated-to-first-page`,
  `no-pool-for-ohlcv`, `ohlcv-unavailable`.
- 503 `rate_limited` with `error.retryAfterS` and `Retry-After` when the keyless mirror's per-minute
  budget is spent and no recent read is cached; the page retries on its own.

## GET /api/holders/{address}

Account-level holder concentration.

```
data: { concentration: Concentration | null, note: string | null }
```

CoinGecko `top_holders` (Analyst) → onchain `getTokenLargestAccounts` (Helius or explicit
`SOLANA_RPC_URL`; public RPCs refuse it, so it is not attempted keyless). If both are unavailable ⇒
`concentration: null` plus a `note` explaining why; the distribution share arrives with
`/api/market?holders=1`. Provider failures are returned as a `200` with `concentration: null` and a
note rather than failing the page.

## POST /api/quote

One quote — a standalone, programmatic single-point quote at any size. (The UI drives
`/api/ladder` for the full ladder.)

```json
{
  "collateralMint": "…",
  "debtMint": "…",
  "sizeUsd": 25000,
  "slippageBps": 50,
  "engine": "onchain-dex"
}
```

`engine` is `"onchain-dex" | "aggregated-rfq"`.

```
data: { row: QuoteRow (status quoted|failed|no_route), referencePrices: [collateral, debt] }
```

- Validates both mints against the chain before quoting (cheap cached check).
- Server converts `sizeUsd → inputRaw` using the current reference price (see
  [CALCULATIONS.md](CALCULATIONS.md) §3).
- 404 `not_found` for missing mints; 502 `no_reference_price` or `upstream_unavailable` for
  provider-level failures. Quote-level failures are returned as a `failed`/`no_route` row.

## POST /api/ladder (NDJSON stream)

The request body is the flat `Scenario`, validated by `ScenarioSchema`, which normalizes sizes
ascending and lanes to onchain DEX then aggregated:

```json
{
  "collateralMint": "…",
  "debtMint": "…",
  "exposureUsd": 50000,
  "impactConstraintPct": 5,
  "ladderUsd": [100, 1000, 10000],
  "slippageBps": 50,
  "engines": ["onchain-dex"],
  "context": { "token": null, "market": null, "concentration": null }
}
```

`context` is optional: the token, market and holder context the page already holds
(`LadderContextSchema`, the shapes a stored reading uses). The reading is assembled from it, so it
agrees with the page beside it and spends no extra keyless reads; whatever is absent, null or
malformed is read server-side. Quotes and reference prices are always the server's own.

Response: `application/x-ndjson`, one JSON event per line, in order:
`{type:"mints", collateral, debt}` → `{type:"meta", startedAt, sizes, engines}` →
`{type:"price", collateral, debt}` → `{type:"row", row: QuoteRow}` (one per quoted size, ascending,
per lane) → `{type:"capacity", capacity: CapacityResult}` (emitted once after the first pass, and
again after cliff refinement) → `{type:"report", id, report: AnalysisReport}`: the run assembles and
stores its own reading from its own quotes and the reference prices it sized them with (context the
request lacks is read while the quotes run). A fatal error emits `{type:"error", code, message}` and
no report; a stopped run emits none either.

- Sequential execution honoring Jupiter rate limits; client abort ⇒ server aborts.
- Aborts after 3 consecutive provider failures (local sizing failures and no-route answers reset
  the counter).
- Rows stream as computed: the UI never waits for the whole ladder.
- 429 `too_many_runs` when two ladder runs from the IP are already active.
- Setup failures: 404 `not_found`, 502 `upstream_unavailable`.

## POST /api/report · GET /api/report?id={id}

The UI only `POST`s when a ladder stream ended before its `report` event (cut short), assembling a
reading from the rows that landed. `POST` builds and persists a report server-side: mint/debt
decimals and reference prices are re-verified; token/market/concentration are re-assembled from the
same cached reads — and reported absent (never replaced with client copies) if a re-fetch throws.
Client-supplied `prices` are accepted for compatibility but ignored.

Request body: `{ scenario, mint, debtVerification?, token, market, concentration, rawQuotes }`, where
`rawQuotes` is at most 64 entries of `{ sizeUsd, engine, status, inputRaw, outRaw?, otherRaw?,
priceImpactPct?, legs?, router?, quoteAt, error? }`. Response: `{ id, report }`.

`GET` fetches the in-memory report (TTL `REPORT_TTL_MS`, default 1 h; max 200 entries) for share
links; 400 `invalid_id` for a malformed id, 404 `expired` after expiry or on another instance (the
UI offers a re-run from the URL-encoded scenario).

## Rate limiting (this server's own, inbound)

Per-IP token bucket: capacity 45, refill ~0.9/s (≈54 req/min steady). The ladder endpoint
additionally allows 2 concurrent runs per IP; concurrent runs beyond that get a 429 `too_many_runs`.
Protects upstream quotas (CoinGecko 500 RPM, Jupiter 1 rps) from burst users.

## Upstream rate-limit policy (outbound)

| Provider | Limit (free/Demo/Analyst) | Policy |
|---|---|---|
| CoinGecko Analyst | 500 RPM | Token bucket capped conservatively at 4 rps; honor 429 `Retry-After`; 2 retries |
| CoinGecko Demo | 30 RPM | Token bucket 24/min steady with burst 24; honor 429 `Retry-After`; 2 retries. Top holders are Analyst-only, so the Demo tier skips that endpoint instead of spending a request on a 401; Helius/RPC supplies account-level holders |
| CoinGecko keyless mirror | 10 RPM | Sliding window of 9/min, bursts allowed (a page's reads go out together); a read more than 6 s from a slot is refused with `rate_limited` + `Retry-After`; a 429 is not retried — the mirror cools down (30 s, or its `retry-after` capped at 60 s); reads are served stale (with their own retrieval time) for up to 15 min when a refetch is refused |
| Jupiter free key | 1 RPS / 60 RPM | Minimum spacing ≥1.05 s between quote starts; honors 429/`x-ratelimit-reset`; 2 retries |
| Jupiter keyless | 0.5 RPS | Minimum spacing ≥2.1 s; same retry policy |
| Helius free | 10 RPC rps / 2 DAS rps | Gate-spaced; never calls `getProgramAccounts` |
| Public RPC | per-method burst limits | 2.2 s minimum spacing + bounded exponential backoff (observed 429s) |
