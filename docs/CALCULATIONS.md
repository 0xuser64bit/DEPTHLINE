# CALCULATIONS — definitions, units, and failure handling

All calculation logic lives in `src/lib/calc/` — deterministic, and testable without
network access. This document is the spec those functions implement.

## 0. Conventions

- **Raw token amounts are integers** (bigint). Never represent token quantities as
  floating point. USD *values* are floats (display-only rounding; comparisons use
  explicit tolerances).
- `decimals`: u8 from the mint account (verified onchain) — the single source of truth
  for normalization. Provider-decimals must match mint decimals or the data item is
  flagged `decimal_mismatch` and excluded from calculations.
- Timestamps: epoch ms UTC everywhere; provenance carries source + timestamp.
- All percentages are reported as percentages (×100), stored as unitless ratios.

## 1. Normalization

```
humanAmount(raw: bigint, decimals) = raw / 10^decimals      // only for display
rawAmount(human: number, decimals) = round(human × 10^decimals)  // via string, not float math
```
`rawAmount` uses decimal-string manipulation (`1.5` → `"15"` + 10^d shift), NOT
`Number` arithmetic — no float error in sizing. Out-of-range sizes are rejected at
input validation.

## 2. Reference pricing

- `refPrice(mint)` = the sourced Jupiter Price v3 price used by every route in
  v1. (CoinGecko's snapshot price is fetched for identity enrichment only and is
  never used as a reference price.) Stored with `source`, `retrievedAt`, `blockId`
  where available.
- **Stablecoins are not assumed to be $1.** USDC is priced from the same source as
  every other asset; its deviation from $1 is displayed in the report.
- `referenceUsdValue(rawAmount, decimals, refPrice)` = human(raw) × refPrice.
- Debt-asset value uses `refPrice(debtMint)` — quoted output value is NOT assumed
  to equal its face amount.

## 3. Quote semantics (per ladder size)

For a quote on input mint C (collateral) → output mint D (debt):

```
inputRaw            = rawAmount(usdSize / refPrice(C), decimals(C))   // exact bigint
referenceOutputValue = referenceUsdValue(inputRaw, C)                  // what a perfect sale returns in USD
quotedOutputValue    = human(outAmountRaw, decimals(D)) × refPrice(D)
shortfallUsd         = referenceOutputValue − quotedOutputValue
shortfallPct         = shortfallUsd / referenceOutputValue × 100       // signed; can be negative
```

- `shortfallPct` is total execution cost vs reference price (spread + depth impact +
  fee), bounded by both sides' reference prices at quote time.
- Jupiter's `priceImpactPct` is a **separate, provider-defined metric** — own column,
  never summed with shortfall, may be negative (esp. RFQ). Pass/fail uses your
  configured constraint, not Jupiter's metric.
- `otherAmountThreshold` (minimum out under quote slippage) shows as
  "worst-case output" — distinct from shortfall, and driven by your slippage setting,
  not the constraint.
- **A quote is a snapshot**, valid against the route's pools at `quoteAt`. Reports
  label all capacity findings as *observed at quote time*.

## 4. Capacity estimation (bounded, observed-only)

Ladder execution: sizes ascending (normalized at the server boundary); each size
is quoted on every enabled lane, onchain DEX first then aggregated. For each size:

- `pass(i)` = quote exists AND shortfallPct ≤ constraint.
- If a size fails, larger sizes are still quoted (per enabled engine, ascending) —
  because routes change with size and a larger size can occasionally route better;
  the cliff is where the *first* violation occurs, not necessarily monotonic.
  Execution aborts only after 3 consecutive provider failures (local sizing
  failures and no-route answers reset the counter).
- **Adaptive refinement:** between the last pass and first failing quoted size, up to
  3 geometric bisection sizes (each quoted on the cliff row's lane) refine the boundary.
  Refined rows are ordinary `QuoteRow`s — no marker field distinguishes them.
- `maxObservedPassingSize` = largest size whose quote passed.
- If the largest configured ladder size passes ⇒ capacity is reported as
  `"≥ {largest} (bound of tested range; true maximum unknown)"`. **No extrapolation.**
- If the smallest size fails ⇒ capacity is `"none observed at tested sizes"`.
- `uncoveredAmount` = max(0, exposure − maxObservedPassingSize) in USD, displayed
  with its caveat (based on observed sizes only).
- Failed/unroutable sizes are recorded (`status: failed|no_route`) and displayed —
  never dropped, never interpolated.

## 5. Market-quality metrics (from CoinGecko Onchain)

- Pool set: from token pools endpoint; dedupe by pool address (pools endpoint and
  pool detail may overlap). `totalReserveUsd` = Σ reserve_in_usd across deduped pools.
  **Reserve liquidity ≠ executable liquidity** — always shown separately from quotes.
- Historical volatility (Parkinson, from pool/token OHLCV, daily):
  `σ_p = sqrt( (1/(4 ln 2)) · mean( ln(H/L)^2 ) )` annualized by √365.
  Requires ≥5 usable candles; else `insufficient_history`.
- Liquidity stability (7d removed-vs-added from `liquidity_events`) is **not
  implemented in v1** — the type carries an optional field for a future Analyst-key
  metric, and nothing estimates it from other data in the meantime.
- Freshness: each data item carries `retrievedAt`; the report computes age and the
  UI shows it. Quote rows are flagged stale past 120s; market and holder data
  carry retrieval timestamps/age labels but no stale flag in v1.

## 6. Concentration (account-level, limitations stated)

From CoinGecko top_holders (Analyst) or `getTokenLargestAccounts` (Helius or a private RPC —
public RPCs refuse this method, so keyless deployments never attempt it):
- `topAccountShare(i)` = balance_raw / supply_raw (bigint ratio).
- `top5Share`, `top10Share` = sums (account-level). `top5Share > 50%` ⇒ caution.
- With neither account-level source, CoinGecko's holder distribution
  (`/tokens/{mint}/info` → `holders.distribution_percentage.top_10`) is used as
  basis `coingecko-distribution`: a share, no accounts. `top10Share > 50%` ⇒ caution.
- Labels: any `wallet_tag` from CoinGecko (exchange/protocol/treasury) is displayed —
  concentration alone is never described as malicious; unknown-owner accounts are
  reported as unknown ownership.
- Concentration is evidence, not a verdict. Freeze/mint authority presence is a fact
  check, reported verbatim (present + address | none). No control-risk claim — the
  report states "authority exists" and links why curators check it.

## 7. Stablecoin / peg handling

- If debt asset is a stable (USDC/USDT/USDS/PYUSD/USD1…), `refPrice` is still sourced;
  peg deviation `|refPrice − 1|` is displayed next to quoted output values.
- If collateral itself is a stable, its own reference price is used identically; peg
  deviation becomes part of market-quality evidence.

## 8. Failure handling (no silent anything)

| Case | Behavior |
|---|---|
| Mint not found onchain | Hard stop: report cannot exist; UI explains |
| Decimal mismatch between providers | Item flagged + excluded from math |
| No pools on CoinGecko but Jupiter has a route | Proceed; market-quality sections labeled "no pool data" |
| No route at a size | Size recorded `no_route`; contributes nothing to capacity |
| Provider timeout/429 | Retry per adapter policy (below); final failure ⇒ size marked failed; report still built |
| No holder data from any source | Section renders "unavailable" with reason; verdict's confidence lowered |
| Missing OHLCV | Volatility labeled insufficient; verdict unaffected but flagged |
| Stale quotes | All ladder rows carry quote timestamps; report header shows total age |

Adapter retry policy: 2 retries, exponential backoff (1s, 2s) + jitter; honor
`Retry-After`/`x-ratelimit-reset`; never retry 4xx (except 429). A CoinGecko 429 needs
≥60s backoff — not viable interactively, so fail fast with a clear message.

## 9. Assessment verdicts (structured, not scored)

The engine emits typed findings; the UI renders them as sections:
`capacity_sufficient | capacity_partial | capacity_insufficient | capacity_unknown |
no_executable_route | insufficient_data`. Each finding lists its evidence items
(source, timestamp, values) — nothing is asserted without a provenance link.

## 10. Provenance taxonomy (every number carries exactly one)

1. `onchain` — verified Solana RPC fact (mint fields, holder accounts)
2. `coingecko` — CoinGecko-reported market data (endpoint + time)
3. `jupiter` — Jupiter quote/price/metadata (endpoint + time)
4. `derived` — computed by this codebase (link to definition in this doc)
5. `user` — user-configured assumption (exposure, constraint, ladder)
6. `unavailable` — absent, with reason
