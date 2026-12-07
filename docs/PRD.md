# PRD — DEPTHLINE

## 1. Product statement

DEPTHLINE is a **collateral preflight engine** for Solana lending markets. It answers
one decision question with evidence:

> *"Can this asset support the liquidation requirements implied by the proposed
> collateral exposure, under explicitly selected market-impact constraints?"*

Not a token scanner. Every screen connects market data to that decision.

## 2. Users & jobs

- **Curator** (Kamino market deployer, Jupiter Lend curator, Loopscale curator, Save
  pool creator): screening a candidate collateral before configuring a market/reserve.
  Job: accept/reject/size, with an artifact for governance or multisig memos.
- **Issuer** (RWA/tokenized-asset teams): preparing a listing pitch; needs the same
  report to prove liquidatability at venue-required sizes.
- Secondary: liquidator operators (route/size pre-flight), research teams.

## 3. Core workflow (v1)

1. **Enter** a Solana mint (or search a token).
2. **Verify** the mint onchain (decimals, supply, authorities; SPL vs Token-2022).
3. **Market snapshot** — reference price, pool discovery, liquidity, volume,
   historical behavior, volatility; data provenance & freshness per item.
4. **Concentration & authority** — top holder accounts, token authority flags
   (mint/freeze), honeypot/gt_score context where available.
5. **Configure scenario** — exposure amount, debt asset (USDC default, configurable),
   impact constraint, quote ladder (sizes + slippage), route mode.
6. **Run capacity engine** — live quotes at ladder sizes (DEX-onchain lane primary;
   RFQ/aggregated lane secondary), shortfall + impact per size, adaptive bounding.
7. **Assessment** — structured verdict: observed capacity vs required exposure,
   uncovered amount, per-lane breakdown, red flags, data confidence + gaps.
8. **Export/share** — copyable/JSON/snapshot-link report.

## 4. Scenario configuration (defaults in brackets)

| Field | Meaning | Default |
|---|---|---|
| Collateral mint | Asset being assessed | — |
| Debt asset | Output of liquidation sale | USDC |
| Exposure | Collateral value backing debt that may need liquidation | [$50,000] |
| Impact constraint | Max acceptable total execution cost (shortfall %) at liquidation size | [5%] |
| Ladder | Quote sizes in USD | [100, 500, 1K, 5K, 10K, 25K, 50K, 100K] (auto-fitted/truncated relative to observed reserve liquidity) |
| Slippage tolerance | Jupiter quote slippage parameter | [50 bps] |
| Route mode | Onchain DEX (build) / Aggregated incl. RFQ (order) / Both | [Onchain DEX] |

The **required liquidation size** is the exposure (what must be sold if the position
defaults) — the engine tests whether the market can execute *that* size within the
constraint, reporting the largest passing size and the uncovered remainder.

## 5. Product outputs (assessment sections)

1. **Market identity** — verified mint, symbol/name, decimals, program, authorities,
   data completeness (which evidence is present/absent).
2. **Market quality** — reference price (+source+time), pool count/reserves, volumes,
   historical volatility, freshness indicators. (LP-stability metrics are not in v1.)
3. **Concentration** — top-account shares, concentration metric (account-level),
   authority flags, labeled limitations (accounts ≠ beneficial owners).
4. **Executable liquidation capacity** (signature section) — quote ladder table+chart:
   per size: input value, quoted output value, shortfall %, API impact metric (separate
   column), legs, route composition, timestamp. Constraint pass/fail per size.
   Largest passing observed size; honest "≥ tested, unknown beyond" language.
5. **Assessment** — coverage verdict vs configured exposure; uncovered amount;
   red flags (freeze authority active, top-account >X%, liquidity < exposure,
   monotonic shortfall cliff); what's missing; explicit non-endorsement (no LTV
   recommendation; not an oracle; not a liquidation guarantee).

## 6. Explicit non-goals (v1)

- No swaps/transactions ever. No wallet connection/signing.
- No composite risk score; no auto-LTV recommendation.
- No AI-generated narrative (deterministic templated text only).
- No position/protocol state reading (that's a v2: "check my market" mode).
- No price feeds integration claims (report ≠ oracle).

## 7. Success criteria (acceptance)

The brief's §12 scenario runs end-to-end on real data for ≥1 asset: enter mint →
verify → CoinGecko market data → pools → holders/authorities → configure → quotes →
calculated outputs → capacity estimate w/ sampling limits → assessment → export.
Zero-fabrication: unavailable data is labeled unavailable.

## 8. Post-hackathon roadmap (not in v1 build)

Saved scenarios/accounts · "check my existing market" (read protocol state) ·
liquidity_events stress alerts · API endpoint for curators · multi-venue liquidator
coverage modeling · EVM replication.
