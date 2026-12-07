# DEPTHLINE

**Collateral preflight for Solana lending markets.**
Before a token becomes collateral — can it actually be liquidated, at the size your exposure implies?

DEPTHLINE is an evidence-backed collateral admission instrument. It verifies a mint onchain,
maps its liquidity, sizes a liquidation scenario to your exposure, and prices each rung of the
sale with **live executable quotations** — reporting the largest sale that fits the execution-cost
constraint you accept, the cliff where the market breaks down, and everything that could not be
measured.

Not a token scanner. Not a risk score. A decision instrument.

---

## Why this exists

Solana lending venues already hard-code the question:

- **Kamino's pre-launch checklist**: *"Price impact has been measured at the expected liquidation
  size"*, *"Token authorities have been checked"* — docs.kamino.com/curators/markets
- **Jupiter Lend**: debt caps *"set at listing based on the available liquidatable liquidity in a
  single session"* — docs.jup.ag
- **Allez Labs** (Kamino's risk partner) requires ≥$500K liquidity at <2% impact before listing
- **Save permissionless pools**: the pool creator must personally ensure a liquidator exists

Until now, the analysis behind these requirements was available only as paid consulting
(Gauntlet $2M/yr, Chaos $3M/yr, LlamaRisk $1M+/yr) or through Kamino's own KRAF dashboard —
which covers **already-listed assets only**, in fixed size buckets.

DEPTHLINE makes the measurement self-serve, pre-listing, cross-venue, and free to run.

---

## What it measures

| Module | Content | Sources |
|---|---|---|
| **Asset verification** | mint existence, program (SPL/Token-2022), decimals, supply, mint & freeze authorities | Solana JSON-RPC (Helius / public) |
| **Market structure** | deduped pools per DEX, reserve liquidity, volumes, Parkinson realized volatility | CoinGecko Onchain (or keyless GeckoTerminal mirror) |
| **Holder concentration** | top accounts w/ share of verified supply, entity labels, account-level limitations | CoinGecko Analyst or onchain RPC |
| **Executable capacity** | live quotes at each ladder size — total execution cost vs sourced reference prices, route composition, worst-case output, failed/routeless runs shown | Jupiter Swap API v2 |
| **Assessment** | deterministic findings + verdict, uncovered exposure, data completeness ledger | derived, provenance-tagged |

### The two quote lanes (labeled separately, never blended)

- **Onchain DEX lane** — Jupiter `/swap/v2/build` (Metis routing): multi-AMM pool routes only.
  This is "what DEX liquidity can actually execute."
- **Aggregated lane** — Jupiter `/swap/v2/order`: best price across engines, **may include RFQ
  market makers** (e.g. `router: "jupiterz"`). RFQ is market-maker inventory, not pool liquidity —
  the `router` field is surfaced so you always know which you are looking at.

### Honest bounds

- Quotes are **point-in-time snapshots**; every row carries its timestamp.
- Capacity claims are **bounded by tested sizes**: if the largest tested size passes, the report
  says "capacity is at least this large; the true maximum was not tested and is unknown."
- Stablecoins are **never assumed to be $1** — USDC is priced from the same source as everything
  else and its peg deviation is displayed.
- Reserve liquidity (pool TVL) and executable liquidity (quotes) are different numbers and are
  always presented as such.
- Holder concentration is account-level: multiple accounts can be one entity. It is a floor, not
  an accusation.

---

## Interface

The UI is a **precision survey instrument**, not a dashboard. Its organising
metaphor is the product's own name: the *depth profile* — a liquidity shelf that
holds within your cost constraint and a cliff where liquidation stops being
economic. Ruled hairlines frame every reading; one signal colour carries the
measurement lane; every number rides with a provenance mark; monospace is the
instrument's hand. It is dark-native, square, and quiet, because it is read in
dark rooms by people with capital at risk.

| Surface | Route |
|---|---|
| Landing — the thesis, drawn | `/` |
| Workbench — dossier → scenario → readings → assessment | `/analyze/{mint}` |
| Method — every formula, unit, and failure rule | `/method` |
| Command palette — ⌘K / Ctrl-K, paste-to-run | landing + workbench |

Report share links are **self-contained**: the whole report is compressed into
the URL fragment and never sent to the server, so a link outlives the in-memory
store. Print the assessment for a governance memo; export the raw ladder as CSV.

## Quick start

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # calculation + adapter suites
pnpm check        # lint + tests + build
```

The app runs with **zero API keys** (keyless fallbacks, slower rate limits, fewer features).
For the full experience create free keys:

```bash
cp .env.example .env.local
```

| Key | Where | Effect |
|---|---|---|
| `COINGECKO_API_KEY` | [coingecko.com/en/api](https://www.coingecko.com/en/api) — hackathon Analyst access via the official form | holders w/ entity labels, deeper OHLCV history, higher quotas |
| `JUPITER_API_KEY` | [developers.jup.ag](https://developers.jup.ag) (free) | 2× quote rate (1 rps vs 0.5) — the ladder runs ~2× faster |
| `HELIUS_API_KEY` | [dashboard.helius.dev](https://dashboard.helius.dev) (free, 1M credits) | reliable holder snapshots + mint verification |

## End-to-end acceptance

```bash
pnpm dev --port 3111
BASE=http://localhost:3111 ./scripts/e2e-smoke.sh
```

## Deploy (free)

```bash
pnpm exec opennextjs-cloudflare build
pnpm exec wrangler deploy          # *.workers.dev — set secrets via `wrangler secret put …`
pnpm preview:cf                    # local workerd preview
```

## Documentation

| Doc | Contents |
|---|---|
| [docs/PRD.md](docs/PRD.md) | product definition, workflow, non-goals |
| [docs/PRODUCT_RESEARCH.md](docs/PRODUCT_RESEARCH.md) | why the problem is real (operator docs, quoted) |
| [docs/COMPETITIVE_ANALYSIS.md](docs/COMPETITIVE_ANALYSIS.md) | who pays today, what exists, the gap |
| [docs/CUSTOMER_PROFILES.md](docs/CUSTOMER_PROFILES.md) | curators, issuers, buyer map |
| [docs/IDEA_EVALUATION.md](docs/IDEA_EVALUATION.md) | alternatives scored, build verdict, risks |
| [docs/API_CAPABILITY_MATRIX.md](docs/API_CAPABILITY_MATRIX.md) | verified endpoints, plans, freshness |
| [docs/DATA_FEASIBILITY.md](docs/DATA_FEASIBILITY.md) | the Stage-1 PoC + raw results |
| [docs/CALCULATIONS.md](docs/CALCULATIONS.md) | every formula, unit, and failure rule |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | typed shapes + invariants |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | stack, adapters, streaming, caching |
| [docs/API_DESIGN.md](docs/API_DESIGN.md) | route surface + rate-limit policy |
| [docs/SECURITY.md](docs/SECURITY.md) | keys, read-only posture, claim hygiene |
| [docs/BUILD_PLAN.md](docs/BUILD_PLAN.md) | execution order + de-scoping decisions |

## Attribution & terms

Market data: [CoinGecko](https://www.coingecko.com) (Onchain/GeckoTerminal coverage).
Quotes & reference prices: [Jupiter](https://jup.ag). Onchain facts: Solana RPC (Helius/public).
Attribution is rendered per datum in the UI and reports, as the CoinGecko free-tier terms require.

This is analysis infrastructure, not financial advice. Read-only: no wallets, no transactions,
no onchain writes of any kind.

## Known limitations (v1)

- Holder concentration needs the CoinGecko Analyst key (hackathon access) or Helius; otherwise the
  report says so explicitly rather than estimating.
- One ladder run ≈ 6–14 quotes; on the free Jupiter tier (1 rps) a run takes ~15–40 s, streamed
  progressively.
- The aggregated/RFQ lane is informational; capacity math uses the lane(s) you enable.
- CoinGecko historical OHLCV is capped at a 6-month window per call (Basic plan behavior).
- No saved accounts, no historical reruns, no multi-network (deliberate v1 scope).
