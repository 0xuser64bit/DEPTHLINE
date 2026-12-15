# Calculations — definitions, units, and failure handling

All calculation logic lives in `src/lib/calc/` — deterministic, and testable without network access.
This document is the spec those functions implement, and the source for the in-app method reference
(`src/lib/method-content.ts`).

## 0. Conventions

- **Raw token amounts are integers** (`bigint`). Never represent token quantities as floating point.
  USD *values* are floats (display-only rounding; comparisons use explicit tolerances).
- `decimals`: u8 from the mint account (verified onchain) — the single source of truth for
  normalization. Provider-reported decimals that disagree with the verified mint cause the quote row
  to be marked `failed` with a `decimal mismatch` error and excluded from calculations.
- Timestamps: epoch ms UTC everywhere; provenance carries source + timestamp.
- All percentages are reported as percentages (×100), stored as unitless ratios.

## 1. Normalization

```
humanAmount(raw: bigint, decimals) = raw / 10^decimals      // only for display
rawAmount(human: number, decimals) = round(human × 10^decimals)  // via string, not float math
```

`rawAmount` quantizes input numbers to ≤12 significant digits, then uses decimal-string manipulation
(`1.5` → `"15"` + 10^d shift), NOT `Number` arithmetic — no float error in sizing. Out-of-range
sizes are rejected at input validation (or produce a failed row if a size rounds below one raw unit).

## 2. Reference pricing

- `refPrice(mint)` = the sourced Jupiter Price v3 price used by every route in the current product.
  Stored with `source: "jupiter-price-v3"`, `retrievedAt`, `blockId`, access `plan`
  (`free-key` | `keyless`) and verified mint `decimals` where available. The token search response
  carries the same Price v3 value/block; `displayPrice` may reuse that copy while it is ≤10 s old and
  labels `endpoint: "/tokens/v2/search"`.
- **Stablecoins are not assumed to be $1.** USDC is priced from the same source as every other
  asset; its deviation from $1 is displayed in the report.
- `referenceUsdValue(rawAmount, decimals, refPrice) = human(raw) × refPrice`.
- Debt-asset value uses `refPrice(debtMint)` — quoted output value is NOT assumed to equal its face
  amount.

## 3. Quote semantics (per ladder size)

For a quote on input mint C (collateral) → output mint D (debt):

```
inputRaw             = rawAmount(usdSize / refPrice(C), decimals(C))   // exact bigint
referenceOutputValue = referenceUsdValue(inputRaw, C)                   // what a perfect sale returns in USD
quotedOutputValue    = human(outAmountRaw, decimals(D)) × refPrice(D)
shortfallUsd         = referenceOutputValue − quotedOutputValue
shortfallPct         = shortfallUsd / referenceOutputValue × 100       // signed; can be negative
```

- `shortfallPct` is total execution cost vs reference price (spread + depth impact + fee), bounded by
  both sides' reference prices at quote time.
- Jupiter's `priceImpactPct` is a **separate, provider-defined metric** — own column, never summed
  with shortfall, may be negative (esp. RFQ). Pass/fail uses the configured constraint, not Jupiter's
  metric.
- `otherAmountThreshold` (minimum out under quote slippage) shows as "worst-case output" — valued
  with verified debt decimals, distinct from shortfall, and driven by the slippage setting, not the
  constraint.
- **A quote is a snapshot**, valid against the route's pools at `quoteAt`. Reports label all capacity
  findings as *observed at quote time*.

## 4. Capacity estimation (bounded, observed-only)

Ladder execution: sizes ascending (normalized at the server boundary); each size is quoted on every
enabled lane, onchain DEX first then aggregated. For each size:

- `pass(i)` = quote exists (`status: "quoted"`) AND `shortfallPct ≤ constraint`.
- If a size fails, larger sizes are still quoted (per enabled engine, ascending) — because routes
  change with size and a larger size can occasionally route better; the cliff is where the *first*
  violation occurs, not necessarily monotonic. Execution aborts only after 3 consecutive provider
  failures (local sizing failures and no-route answers reset the counter).
- **Adaptive refinement:** between the last pass and first failing quoted size, up to 3 geometric
  bisection sizes (each quoted on the cliff row's lane) refine the boundary. Refined rows are
  ordinary `QuoteRow`s — no marker field distinguishes them (the UI marks sizes not in the configured
  ladder as "refined" for display). Refinement is skipped when the cliff is a provider failure or
  no-route rather than a constraint violation.
- `maxObservedPassingUsd` = largest size whose quote passed (across lanes).
- `boundNote`: if the largest tested size passes, the report says capacity is at least that size and
  the true maximum is unknown (and notes non-monotonic routing if some smaller size failed). **No
  extrapolation.**
- If the smallest size fails (or nothing passes), capacity is `"none observed at tested sizes"`; UI
  readouts show None / no tested size cleared the limit.
- `uncoveredUsd` = `max(0, exposure − maxObservedPassingUsd)` when a passing size exists; `null` when
  none passed (the UI treats the whole exposure as uncovered).
- Failed/unroutable sizes are recorded (`status: failed|no_route`) and displayed — never dropped,
  never interpolated.

## 5. Market-quality metrics (from CoinGecko Onchain)

- Pool set: from the token pools endpoint (first page, up to 20 pools); dedupe by pool address
  retaining the larger reserve, sorted by reserve descending. `totalReserveUsd` = Σ `reserveUsd`
  across deduped pools; `volumeUsd24h` = Σ deduped 24h volume. **Reserve liquidity ≠ executable
  liquidity** — always shown separately from quotes. A full first page emits
  `pool-list-truncated-to-first-page` so totals are presented as a lower bound.
- Historical volatility (Parkinson, from the most liquid pool's daily OHLCV, up to 90 candles):
  `σ_p = sqrt( (1/(4 ln 2)) · mean( ln(H/L)^2 ) )` annualized by √365. Requires ≥5 usable candles
  (`H > 0`, `L > 0`, `H ≥ L`); else `insufficient_history`. Window days is the span the usable
  candles cover.
- Liquidity stability (7d removed-vs-added from `liquidity_events`) is **not implemented** — the
  type carries an optional field for a future Analyst-key metric, and nothing estimates it from
  other data in the meantime.
- Freshness: each data item carries `retrievedAt`; provenance displays retrieval time. Quote rows
  are flagged stale in the UI past 120 s (`QUOTE_STALE_MS`); market and holder data carry retrieval
  timestamps via provenance but no stale flag in the current product.

## 6. Concentration (account-level, limitations stated)

From CoinGecko `top_holders` (Analyst) or `getTokenLargestAccounts` + `getTokenSupply` (Helius or an
explicit `SOLANA_RPC_URL` — public RPCs refuse the method, so keyless deployments never attempt it):
- `topAccountShare(i)` = balance_raw / supply_raw (bigint ratio on the RPC path; CoinGecko supplies
  its own reported share for `coingecko-holders`).
- `top5Share`, `top10Share` = sums (account-level). `top5Share > 50%` ⇒ caution.
- With neither account-level source, CoinGecko's holder distribution
  (`/tokens/{mint}/info` → `holders.distribution_percentage.top_10`) is used as basis
  `coingecko-distribution`: a share, no accounts. `top10Share > 50%` ⇒ caution.
- Labels: any `wallet_tag` from CoinGecko (exchange/protocol/treasury) is displayed — concentration
  alone is never described as malicious; unknown-owner accounts are reported as unknown ownership.
- Concentration is evidence, not a verdict. Freeze/mint authority presence is a fact check,
  reported verbatim (present + address | none). No control-risk claim — the report states "authority
  exists" and explains why curators check it.

## 7. Stablecoin / peg handling

- If debt asset is a known stable (USDC/USDT/USDS/PYUSD/USD1…), `refPrice` is still sourced; peg
  deviation `|refPrice − 1|` is displayed next to quoted output values.
- If collateral itself is a stable, its own reference price is used identically; peg deviation
  becomes part of market-quality evidence.

## 8. Failure handling (no silent anything)

| Case | Behavior |
|---|---|
| Mint not found onchain | Hard stop: report cannot exist; UI explains why |
| Decimal mismatch between providers | Row marked failed with `decimal mismatch`; excluded from math |
| No pools on CoinGecko but Jupiter has a route | Proceed; market-quality sections labeled missing/no pool data |
| No route at a size | Size recorded `no_route`; contributes nothing to capacity |
| Provider timeout/429 | Retry per adapter policy below; final failure ⇒ size marked failed; report still built |
| No holder data from any source | Section renders "unavailable" with reason; finding notes the gap; no estimate |
| OHLCV read fails | `ohlcv-unavailable` gap and volatility unavailable (distinct from insufficient history); verdict unaffected but flagged |
| Too few OHLCV candles | Volatility labelled `insufficient_history` (fewer than 5 usable candles); verdict unaffected but flagged |
| Stale quotes | All ladder rows carry quote timestamps; UI flags rows older than 120 s; report shows reading time |

Adapter retry policy: up to 2 retries (provider-specific defaults) with exponential backoff (1 s,
2 s) + jitter; honor `Retry-After` / `x-ratelimit-reset` hints capped at 30 s; never retry 4xx other
than 408/429. A keyless CoinGecko mirror 429 is not retried: the mirror cools down (its `retry-after`
capped at 60 s, otherwise 30 s), returns `rate_limited`, and serves a recent stale read when one is
available (up to 15 min past TTL). Solana RPC retries retriable JSON-RPC codes/network errors with
1.2 s/2.4 s backoff (capped 30 s).

## 9. Assessment verdicts (structured, not scored)

The engine emits typed findings; the UI renders them as sections:
`capacity_sufficient | capacity_partial | capacity_insufficient | capacity_unknown |
no_executable_route | insufficient_data`. Each finding lists its evidence items (source, timestamp,
values) — nothing is asserted without a provenance link.

- `no_executable_route`: no quoted rows, at least one `no_route`, no failed rows.
- `insufficient_data`: no quoted rows otherwise (e.g. all failed).
- `capacity_insufficient`: quoted rows exist but no tested size passed the limit.
- `capacity_sufficient`: `maxObservedPassingUsd ≥ exposureUsd`.
- `capacity_unknown`: the largest tested size passed, but it is below the exposure (coverage
  unproven; UI offers to sound up to the exposure).
- `capacity_partial`: a passing size exists below exposure and the largest tested size did not pass.

## 10. Provenance taxonomy (every number carries exactly one)

1. `onchain` — verified Solana RPC fact (mint fields, holder accounts)
2. `coingecko` — CoinGecko-reported market data (endpoint + plan + time)
3. `jupiter` — Jupiter quote/price/metadata (endpoint + plan + time)
4. `derived` — computed by this codebase (link to definition in this doc)
5. `user` — user-configured assumption (exposure, constraint, ladder)
6. `unavailable` — absent, with reason
