# Idea Evaluation — DEPTHLINE (verdict and alternatives)

Date: 2026-12-05 · Decision: **BUILD DEPTHLINE** with the scope defined in PRD.md.

## 1. Scoring the original hypothesis

| Criterion | Score | Evidence |
|---|---|---|
| Problem is real | 5/5 | The question is quoted verbatim in five venues' own docs (see PRODUCT_RESEARCH.md §2) |
| Buyer exists & reachable | 4/5 | Named curators (Gauntlet, Allez, Steakhouse, Re7, Sentora, Galaxy…) and issuers; Save creators are the sharpest underserved segment |
| Data obtainable at $0 | 5/5 | Stage 1 PoC ran end-to-end on free access (DATA_FEASIBILITY.md) |
| Wedge vs incumbents | 4/5 | KRAF is listed-only + fixed buckets; Allez sells it as a service; nothing self-serve for unlisted tokens |
| Solo-buildable | 4/5 | Proven by PoC; the hard part is calculation correctness, not infrastructure |
| Hackathon fit (CoinGecko essential) | 5/5 | CoinGecko Onchain provides pool discovery, OHLCV, holders (wallet_tag), liquidity events, gt_score — the evidence base |
| Risk: incumbent extension | 3/5 | KRAF could extend; but business-model conflict (they sell the analysis) |

**Weighted verdict: build.** The core hypothesis survives contact with research.

## 2. Scope changes forced by evidence

1. **RFQ must be labeled separately.** Live PoC: `/swap/v2/order` returned
   `router: "jupiterz"` — an RFQ market-maker quote, not pool liquidity. DEPTHLINE's
   primary capacity engine uses `/swap/v2/build` (Metis onchain routing) and shows
   RFQ/aggregated as a separate, clearly-labeled lane. Never blend them.
2. **Reference pricing must be sourced, not assumed.** USDC traded at $0.9994 (Price
   v3). Stablecoin assumptions are computed, not hardcoded.
3. **Public RPC cannot support holder snapshots at production rate.** Helius free plan
   (or the hackathon CoinGecko Analyst key) is required; public RPC is a throttled
   fallback only.
4. **Capacity claims are bounded by observed quotes.** If the largest tested size
   passes the constraint, the report says "≥ tested size; true maximum unknown," never
   an invented number.
5. **No composite risk score in v1.** Curator docs use explicit checklists; a fake
   single score would be noise. We produce structured evidence + red-flag surfacing.

## 3. Alternatives considered and scored (see COMPETITIVE_ANALYSIS.md for detail)

| Alternative | Buyer clarity | Pain evidence | CG essential | Solo-build | Verdict |
|---|---|---|---|---|---|
| **Collateral preflight (DEPTHLINE)** | 4.5 | 5 | 5 | 4 | **Build** |
| Liquidatable-position finder / liquidator alpha | 3.5 | 4 | 2.5 | 3 | Later feature (exit-pricing module), not now: streaming/latency arms race |
| New-pool discovery for LPs | 3 | 2.5 | 2 | 4.5 | Rejected: saturated space (GeckoTerminal, DEXScreener, Birdeye) |
| Market-maker / treasury marketability screener | 3 | 3 (inferred) | 4.5 | 4 | Deferred: plausible but undocumented buyer; revisit with direct conversations |
| Issuer "listing readiness" report | 4 | 3.5 | 5 | 4.5 | Folded INTO DEPTHLINE as the export/share artifact |

## 4. Residual risks and mitigations

| Risk | Mitigation |
|---|---|
| Jupiter rate limits (keyless 0.5 rps; free key 1 rps) | Adaptive sequential ladder w/ caching, visible progress, reduced default ladder; document free-key setup |
| CoinGecko Onchain needs Analyst for labelled holders (Demo excludes it) | Shipped production uses Helius free for top-20 onchain accounts, falls back to CoinGecko's top-10 distribution, and is Analyst-ready for labelled holders; gaps degrade honestly |
| One-off usage (low return rate) | Position as recurring tool (re-check before cap raises, stress re-runs); export artifacts create share loops |
| Long-tail tokens with no quotes at all | Honest "no executable route" verdicts are themselves the product's answer |

## 5. Product framing (final)

**DEPTHLINE is a collateral preflight engine.** Token + exposure + impact constraint
in; evidence-backed liquidation-feasibility answer out — provenance on every number,
shareable report as the artifact. Target: Solana lending curators and issuers.
Track: Trading & Financial Markets.
