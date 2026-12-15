# API Capability Matrix — DEPTHLINE

Date: 2026-12-05 · Endpoints verified against official docs (docs.coingecko.com,
developers.jup.ag, docs.helius.dev) and live-tested where marked ✅.

## 1. CoinGecko

Base URLs: paid keys → `pro-api.coingecko.com/api/v3` (`x-cg-pro-api-key`);
Demo keys → `api.coingecko.com/api/v3` (`x-cg-demo-api-key`). Hackathon grants
**Analyst** (500k calls, 500 RPM, REST+WS, until 2026-12-31) via official form.
Plan gates verified from docs: **Analyst+** = Analyst/Lite/Pro/Enterprise.

| Endpoint | Data returned | Availability | Plan | Freshness | Product usage |
|---|---|---|---|---|---|
| `/onchain/networks/solana/tokens/{mint}` ✅(docs) | Price in USD, FDV, 24h volume, market-cap, liquidity, price-change buckets | All plans | Demo+ | ~60s (Demo) / faster paid | Token market snapshot — the "market quality" module |
| `/onchain/networks/solana/tokens/{mint}/info` | Metadata: name, symbol, image, socials, **gt_score + breakdown, gt_verified, is_honeypot, launchpad_details (graduation), holders.count + distribution_percentage, mint_authority, freeze_authority, developer_address, developer_holding_percentage** | All plans | Demo+ | Same | Market identity + token-authority/concentration evidence |
| `/onchain/networks/solana/tokens/{mint}/pools` | Top pools: dex id, reserve_in_usd, volume 24h, price, base/quote tokens, pool created_at | All plans | Demo+ | ~60s | Pool discovery → which pools/route assets back the token |
| `/onchain/networks/solana/pools/{addr}` `/pools/multi/{addrs}` | Pool detail: reserve_in_usd, volume, tx counts, price change buckets | All plans | Demo+ | ~60s | Liquidity quality per pool; avoid double-counting by deduping pool addresses |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day,hour,minute,second}` ✅ | OHLCV candles `[t,o,h,l,c,v]`; 6-month window/call; `include_empty_intervals` | All plans | Demo+ (Analyst: history from 2021-09) | Per candle | Historical behavior + Parkinson volatility |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/{tf}` | Token OHLCV from its most-liquid pool | **Analyst+** (NOT on Demo) | Analyst+ | Per candle | Volatility even when top pool ambiguous |
| `/onchain/networks/solana/tokens/{mint}/top_holders` ✅ | Up to **40 holders on Solana** (50 elsewhere): address, balance, share %, `wallet_tag` (exchange/protocol/treasury labels), optional pnl | **Analyst+** (NOT on Demo) | Analyst+ | Periodic reindex | Holder concentration with entity labels |
| `/onchain/networks/solana/tokens/{mint}/holders_chart` | Historical holder count (7d/30d/max) | **Analyst+** | Analyst+ | Daily | Adoption/distribution trend |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | LP add/remove events | **Analyst+** | Analyst+ | Real-time-ish | LP flight risk — liquidity *stability*, not just level |
| `/onchain/networks/solana/tokens/{mint}/top_traders`, `/trades` | Top traders / trades | **Analyst+** | Analyst+ | Real-time-ish | Optional; wash-volume context. **v1: not integrated** (not decision-critical) |
| `/onchain/pools/megafilter` | Universe scanning w/ holder filters | **Analyst+** | Analyst+ | ~60s | Future: bulk screening; v1 single-token only |
| `/coins/markets?category=solana-ecosystem` ✅ (public v3 works keyless, rate-limited) | Listed coin market data | Free keyless | Public | 45s | Fallback discovery for listed tokens |
| Keyless GeckoTerminal mirror (`api.geckoterminal.com/api/v2`) | Same onchain data, no key, 10 RPM (Dec 2026) | Free | Public | Same | Fallback when CG key absent |

**Key check:** keyless `/onchain/*` on api.coingecko.com returns 401 — you need a keyed
CoinGecko plan (Demo for pools/info/OHLCV; Analyst for `top_holders`), or the free
keyless GeckoTerminal mirror. Production uses the Demo key + Helius top-20 accounts.

## 2. Jupiter

Base: `api.jup.ag`. **Keyless 0.5 rps / 30 rpm; Free key 1 rps / 60 rpm** (Free tier:
$0, unlimited credits). `lite-api.jup.ag` is deprecated in favor of `api.jup.ag`
keyless; `JUPITER_API_KEY` via `x-api-key` header. Token/Price/Swap share one bucket.

| Endpoint | Data | Notes | Product usage |
|---|---|---|---|
| `GET /swap/v2/build` ✅ live-tested | Quote (inAmount, outAmount, otherAmountThreshold, priceImpactPct, routePlan legs w/ AMM labels+percent) **+ raw swap instructions (ignored)** | **Metis onchain routing only** — no RFQ. Requires `taker` (any valid pubkey; no tx signed/sent). This is DEPTHLINE's primary capacity engine: "what DEX liquidity can actually execute." | DEX-only liquidation quotes |
| `GET /swap/v2/order` ✅ live-tested | Quote + tx; **router field** ("jupiterz" etc. = RFQ; "metis" = onchain) | Meta-aggregator: Metis + JupiterZ RFQ + Dflow + OKX. **Not pool liquidity** — MM inventory. Shown as separate lane | Aggregated/RFQ lane, explicitly labeled |
| `directRouteOnly=true` ✅ live-tested | Single-AMM route | On /order; supported by the adapter's `directRouteOnly` option but not passed by any product caller in v1 | Route composition analysis (adapter capability) |
| `GET /price/v3?ids=` ✅ | usdPrice, liquidity, blockId, decimals | Sourced reference prices (USDC ≠ $1 assumed — measured) | Reference pricing for shortfall math |
| `GET /tokens/v2/search?query=` ✅ | Metadata: decimals, supply, liquidity, organicScore(+Label), topHolders, tokenProgram, icon | Free | Token discovery + fallback metadata |
| `GET /tokens/v2/` variants (recent/toporganic…) | Discovery feeds | Optional | Asset pickers |

Rate-limit headers verified (`x-ratelimit-remaining/current/reset`) — used by adapter.

## 3. Solana (onchain facts — verified in PoC)

| Source | Data | Limits | Usage |
|---|---|---|---|
| Helius free (1M credits/mo, 10 RPC rps, 2 DAS rps, DAS=10 credits) | `getAccountInfo` (mint decimals/authorities), `getTokenLargestAccounts` (top-20 accounts), `getAsset` (Token-2022 metadata incl. extensions), `getTokenAccounts` | Free | Production path for holder snapshot + mint verification |
| Public RPC (`api.mainnet-beta.solana.com`) | Same read methods | ~aggressive per-method 429s (observed) | Throttled fallback w/ backoff |
| `getProgramAccounts` | Full holder enumeration | 5 rps max on Helius free — too heavy; skip in v1 | Not used v1 |

Holdings from `getTokenLargestAccounts` are *token accounts*; multiple accounts may
map to one beneficial owner (or a vault) — reports must state this limitation.

## 4. Plan math

One DEPTHLINE run ≈ info(1) + pools(1) + pool-ohlcv(1) ⇒ 3 CoinGecko calls on the
Demo plan (top_holders is skipped off Analyst; quote ladder ≈6–12 Jupiter calls on a
separate quota; Helius handles mint verification + top-20 accounts). Demo's 10k/month
supports ~3,000 runs/month; Analyst (500k calls, 500 RPM) adds entity-labelled
top_holders and deeper history. Post-hoc options: Basic (100k, $35/mo) for pools/info/
OHLCV, Analyst ($129/mo) for labelled holders, or the shipped distribution/Helius
fallbacks keeping the MVP free.
