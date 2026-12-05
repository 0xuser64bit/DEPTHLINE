# Competitive Analysis — DEPTHLINE

Date: 2026-12-05 · All pricing/claims below verified against primary sources where
linked; unverified items flagged.

## 1. Enterprise risk providers (who pays, what they deliver)

| Vendor | What they do | Verified price | Self-serve? | Quote-based capacity? |
|---|---|---|---|---|
| Gauntlet | Risk-for-protocols + vault curation ($1.8B TVL). Simulation-driven parameter recommendations. | $2M/yr Aave renewal (governance.aave.com/t/arc-updated-gauntlet-aave-renewal/11013) | No | No — Monte Carlo only |
| Chaos Labs | Risk-as-a-service (ex-Aave primary); Edge oracle w/ risk engine; Risk Oracles on GMX/Aave. Exited Aave Apr 2026. | $3M/yr Aave early renewal | No | Dynamic price-impact params on GMX; no public tool |
| LlamaRisk | Asset onboarding assessments + risk oracles (Chainlink RTR). EVM-centric. | $1M/yr (epoch 3), $725k/yr Curve | No | No |
| Allez Labs | Kamino's risk partner; KRAF dashboard; whitelabel "list your asset" service. | Not public (unverified) | No | KRAF = Jupiter quote ladders, Kamino-listed assets only, fixed buckets |
| Credora | Risk ratings (A+→D); market ratings via 100,000 simulated liquidation paths vs real liquidity. | Not public (unverified) | Browse only | Simulation, not live quotes; EVM-first |

**Takeaway:** the measurement our product performs exists only (a) as a paid service,
(b) inside Kamino's own tooling, or (c) as simulation. None is self-serve,
pre-listing, or cross-venue.

## 2. Solana lending venues and their collateral-admission models

| Venue | Model | Who decides collateral | Long-tail policy |
|---|---|---|---|
| Kamino | Permissionless isolated markets + curated vaults | Curators/issuers | V2 isolated markets (BONK, Fartcoin, xStocks, RWAs); 5-dimension asset assessment |
| Jupiter Lend | Isolated vaults w/ rehypothecation; Fluid engine | Named curators (Sentora, Bitwise, Fluid) | Debt caps set from "available liquidatable liquidity in a single session" |
| Project 0 (marginfi) | Prime broker, unified margin across venues | Team/admin-gated | Historic borrow-only / isolated tiers for "unpredictable liquidity" |
| Drift | Lend within perps venue; isolated pools | Team/admin | Oracle "sanitization bands" per tier (10%/20%/50%) |
| Save (ex-Solend) | Permissionless pools | Pool creator (pays fee, earns 20%) | Creator must provision oracle AND run a liquidator; long-tail pools were withdrawn-only in 2023 |
| Loopscale | Order-book fixed-rate lending; whitelisted liquidators | Vault curators; issuer-driven onboarding | Quasi-reverse-Dutch liquidation; 200 collateral assets/vault |

**The ICP with the sharpest pain is the Save permissionless pool creator** (contractually
responsible for a liquidator, no in-house risk team) and the **asset issuer preparing
for listing** (OnRe, Oro, Etherfuse, Backed/xStocks, Remora — each of whom onboarded
via manual BD conversations). Both are documented in the venue docs.

## 3. Liquidation-capacity tooling — is an analog anywhere?

- **Solana:** KRAF (listed-only, fixed buckets). Liquidator bots exist (Kamino
  terminator, Project 0 guide) — execution tooling, not admission analysis.
- **EVM:** DeFi Simulator (position health calculator, no DEX quotes); Morpho quoter
  bots (execution). Credora is simulation-based.
- **Negative finding:** extensive search found no self-serve, quote-based,
  liquidation-capacity product anywhere (based on search, not proof of absence).
- Three same-week hackathon prototypes (mark-to-exit, sellable, tinderbox) target
  adjacent questions (treasury exit value / sellability) — validation, not competitors.

## 4. Data infrastructure competitors (what we build ON, not against)

| Provider | Relevance to DEPTHLINE |
|---|---|
| CoinGecko Onchain (GeckoTerminal data) | Pool discovery per token, pool OHLCV, top holders (wallet_tag'd), liquidity events, gt_score/honeypot flags — the evidence base (see API_CAPABILITY_MATRIX.md) |
| Jupiter Swap API v2 | The only aggregated executable-quote surface on Solana; `/swap/v2/build` = Metis onchain routing only (what we use for DEX capacity), `/swap/v2/order` = incl. RFQ MMs (shown as separate lane) |
| Jupiter Token/Price APIs | Free token metadata, organic scores, sourced reference prices |
| Helius | Holder snapshot + mint authority verification on free plan |
| Birdeye / GeckoTerminal UI | Retail analytics; no liquidation-capacity framing, no decision output |

## 5. Differentiation summary

1. Decision-oriented output (capacity vs. configured exposure) vs. market-data display.
2. Live executable quotes with explicit routing-source labeling (onchain vs RFQ).
3. Pre-listing and unlisted-token coverage (KRAF cannot do this).
4. Cross-venue neutrality.
5. Evidence-backed reports with provenance (onchain facts vs provider market data vs
   derived calculations vs user assumptions — never blended).
