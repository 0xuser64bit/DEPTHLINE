# Product Research — DEPTHLINE

Date: 2026-12-05 · Status: validated (see IDEA_EVALUATION.md for the verdict)

## 1. The problem, stated from first principles

A Solana lending market that accepts a token as collateral is implicitly underwriting a
liquidation: the moment the position goes underwater, the market (or its liquidator
network) must sell that token into DEX liquidity for a price low enough that the
liquidation bonus still leaves profit. If sell-side capacity is thinner than the
exposure, liquidations become unprofitable, liquidators walk away, and the market
ends up with bad debt.

**The admission decision is therefore not "is the price real?" but "can this asset
be sold at the sizes our exposure implies?"** Oracle tooling (Pyth confidence
intervals, Scope staleness guards, Chaos Edge) measures price *trust*. None of it
measures *exit capacity*. A perfectly-priced token with $80K of depth is still
unliquidatable at scale.

## 2. The industry already says this is the decision that matters

Direct quotations from the operators' own documentation (verified December 2026):

| Operator | Documented statement |
|---|---|
| Kamino pre-launch checklist | *"Price impact has been measured at the expected liquidation size"*, *"Token authorities have been checked, including mint and freeze authority"*, *"Liquidator coverage has been confirmed before launch"* — docs.kamino.com/curators/markets/plan-your-market |
| Kamino market-risk docs | *"If the price impact of selling the collateral exceeds the liquidation bonus, the liquidation is unprofitable… the position becomes bad debt"* — docs.kamino.com/risk/market-risk/liquidity |
| Jupiter Lend | *"Every vault has a hard cap on total debt, set at listing based on the available liquidatable liquidity in a single session"* — docs.jup.ag/user-docs/earn/lend/markets |
| Allez Labs whitelabel terms | Requires ≥$500K on-chain liquidity with <2% price impact *"explicitly so liquidators can profitably unwind underwater positions"* — allez.xyz/markets |
| Save permissionless pools | *"If you are listing a new token that isn't present on the Solend platform, you will need to set up a liquidator"*; pool creators are *"responsible for ensuring that a liquidator is operating"* — docs.save.finance/permissionless-pools |
| Project 0 (ex-marginfi) liquidator guide | *"Check that a profitable route exists to swap seized collateral to the debt token"*; *"Be conservative — start at 70-80% of the theoretically liquidatable amount"*; *"If no viable swap route exists… you can lose money"* — docs.0.xyz/guides/liquidating-accounts |
| Kamino auto-deleverage rationale | Mechanism exists for *"too much of an asset backing loans as collateral than can be successfully liquidated"* — kamino.com/docs/risk/safeguards/auto-deleverage |

The workflow exists, is mandatory, and today is performed manually, by consultants,
or with tools locked to already-listed assets.

## 3. How the market currently does this (and who pays)

- **Enterprise risk shops** (Gauntlet $2M/yr from Aave; Chaos Labs $3M/yr at renewal;
  LlamaRisk $1–1.5M/yr from Aave, $725K/yr from Curve) perform collateral admission
  as bespoke consulting. Enterprise-only, sales-led, weeks-long.
- **Allez Labs** runs the closest service on Solana: list-your-asset-as-a-service for
  Kamino (due diligence → risk assessment → parameters → launch). Contact-sales.
- **Credora** (RedStone-acquired) rates markets by simulating 100,000 liquidation
  paths *"against the liquidity actually available"* — simulation, EVM-first.
- **Kamino KRAF** (risk.kamino.finance, maintained by Allez) shows live Jupiter-based
  price-impact-at-size for **listed assets only**, in fixed buckets ($10K–$1M+).
- **Hackathon-week prototypes** (`mark-to-exit`, `sellable`, `tinderbox`) validate the
  same demand but have zero distribution and are not lending-aware.

## 4. What is missing (the gap DEPTHLINE occupies)

1. **Pre-listing coverage.** Every existing tool either covers listed assets (KRAF) or
   sells human analysis. Nothing answers "can token X be liquidated?" for an *unlisted*
   token, self-serve, in minutes.
2. **Quote-based capacity, not reserve math.** Kamino's research and independent
   validation (mark-to-exit harness findings) both observed constant-product/reserve
   estimates diverge materially from executable quotes; RFQ-routed quotes behave
   differently from DEX-only routes. DEPTHLINE measures executable quotes directly and
   labels routing source (onchain DEX vs RFQ) precisely.
3. **Cross-venue neutrality.** KRAF is Kamino-branded. Curators on Jupiter Lend,
   Loopscale, Project 0, Drift, Save have no equivalent.
4. **The configured-exposure connection.** Existing dashboards show market stats.
   DEPTHLINE connects them to a *decision*: given exposure E, impact limit L, what is
   the observed saleable size, what is uncovered, and where does the market break down?

## 5. Evidence that the data exists (Stage 1 PoC)

`scripts/poc/feasibility.mjs` ran the full pipeline on real Solana assets using only
free, unauthenticated access (see DATA_FEASIBILITY.md and feasibility-report.json):

- Mint verification, reference pricing, token metadata, quote ladders: **all live**.
- The ladder separates the three tiers cleanly: JUP ≈ 0.5% shortfall at $50K sale,
  WIF ≈ 2.8%, swarms (long-tail, $450K liquidity) ≈ 9.7% — exactly the signal a
  curator needs, at a size below Kamino's smallest listed bucket for unlisted assets.
- Holder concentration requires either the hackathon CoinGecko Analyst key (granted)
  or Helius (free). Public RPC works but rate-limits hard (429) — documented.

## 6. Honest counter-evidence

- KRAF could productize outward; Kamino/Allez could extend to unlisted assets. Counter:
  their business model sells the analysis (Allez) or serves their own listed universe;
  a neutral cross-venue tool has no conflict.
- The buyer is a small population. Counter: buyer *quality* is high (funds moving real
  capital into markets), the per-report value is concrete, and issuers (the other side)
  outnumber curators and need the same report to *get* listed.
- This is also being built by three hackathon teams this week. Counter: none shipped as
  products yet; distribution and lending-venue specificity are the moat in the near term.
