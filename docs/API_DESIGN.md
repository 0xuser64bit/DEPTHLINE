# API_DESIGN — internal API surface

Base: same-origin Route Handlers under `/api`. All responses:
`{ ok: true, data, provenance }` or `{ ok: false, error: { code, message, details? } }`.
Errors: 400 invalid input · 404 not found · 429 upstream rate limit (pass-through
semantics) · 502 upstream failure · 503 provider unavailable.

## GET /api/mint/{address}

Onchain verification + token identity.

```
data: { mint: MintVerification, token: TokenIdentity | null,
        referencePrice: ReferencePrice | null }
```
- 404 if mint not found on chain (`not_found`).
- Solana adapter: Helius RPC when `HELIUS_API_KEY` set, else public RPC (throttled).
- Jupiter token search merged as `token` (metadata/organic score).

## GET /api/market/{address}

CoinGecko onchain market quality.

```
data: { market: MarketQuality, referencePrice: ReferencePrice }
```
- `?pools=1` forces pool refresh. With no CoinGecko key: uses keyless GeckoTerminal
  mirror when available; else `market` returned with `dataGaps: ["coingecko_unavailable"]`
  and provenance explains (calculator still works on Jupiter lane alone).
- OHLCV: `?ohlcv=1` includes volatility stats (one extra call, cached 10m).

## GET /api/holders/{address}

```
data: { concentration: Concentration | null }
```
Order of preference: CoinGecko top_holders (Analyst) → Helius `getTokenLargestAccounts`
→ public RPC (last resort). If all unavailable ⇒ `concentration: null` +
`{ kind:"unavailable", reason }` (UI renders honest gap).

## POST /api/quote

One quote — used by scenario preview and engine comparisons.

```json
{ "collateralMint": "…", "debtMint": "…", "sizeUsd": 25000,
  "slippageBps": 50, "engine": "onchain-dex" | "aggregated-rfq" }
```
```
data: QuoteRow (status quoted|failed|no_route)
```
- Validates mints against the chain before quoting (cheap cached check).
- Server converts `sizeUsd → inputRaw` using current reference price (CALCULATIONS §3).

## POST /api/ladder  (NDJSON stream)

```json
{ "scenario": Scenario, "refine": true }
```
Response: `application/x-ndjson`, one JSON per line:
`{type:"meta", startedAt, sizes, engines}` → `{type:"row", row: QuoteRow}` … →
`{type:"capacity", capacity: CapacityResult, findings: Finding[], verdict}`.
- Sequential execution honoring Jupiter rate headers; client abort ⇒ server aborts.
- Rows stream as computed: UI never waits for the whole ladder.

## GET /api/report/{id}

Fetches a completed in-memory report (TTL 1h) for share links. 404 after expiry —
the UI then offers re-run via URL-encoded scenario.

## Rate limiting (this server's own, inbound)

Per-IP token bucket: 60 req/min general; ladder endpoints: 2 concurrent runs per IP.
429 responses carry `Retry-After`. Protects our upstream quotas (CoinGecko 500 RPM,
Jupiter 1 rps) from burst users.

## Upstream rate-limit policy (outbound)

| Provider | Limit (free/hackathon) | Policy |
|---|---|---|
| CoinGecko Analyst | 500 RPM | Token bucket; honor 429 `Retry-After`; 2 retries |
| CoinGecko keyless mirror | ~30 RPM | Same, tighter budget |
| Jupiter free key | 1 RPS / 60 RPM | Honor `x-ratelimit-reset`; pacing ≥1.05s between quotes; 2 retries |
| Jupiter keyless | 0.5 RPS | Pacing ≥2.1s |
| Helius free | 10 RPC rps / 2 DAS rps | Bucket; never call getProgramAccounts |
| Public RPC | per-method burst limits | 2s min spacing + exponential backoff (observed 429s) |
