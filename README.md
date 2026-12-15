# DEPTHLINE

**Collateral preflight for Solana lending markets.**
Can this token actually be liquidated — at the size your exposure implies, at a cost you can accept?

Search a token by name or paste its mint. DEPTHLINE verifies it onchain, maps its liquidity, and
quotes a liquidation ladder with **live executable prices**. You get the largest sale that fits your
execution-cost limit, the cliff where the market breaks, what stays uncovered — and everything that
couldn't be measured, labelled as such.

Not a token scanner. Not a risk score. A decision instrument.

Built for the **Long Tail: CoinGecko API Hackathon on Solana** (CoinGecko API × Superteam, December
2026). Track: Trading & Financial Markets.

---

## Why it exists

Solana lending venues already require this question to be answered:

- **Kamino's pre-launch checklist**: *"Price impact has been measured at the expected liquidation
  size"*, *"Token authorities have been checked"* — docs.kamino.com/curators/markets
- **Jupiter Lend**: debt caps *"set at listing based on the available liquidatable liquidity in a
  single session"* — docs.jup.ag
- **Allez Labs** (Kamino's risk partner) requires ≥$500K liquidity at <2% impact before listing
- **Save permissionless pools**: the pool creator must personally ensure a liquidator exists

That analysis has meant paid consulting or tools covering **already-listed assets only**. DEPTHLINE
makes it self-serve, pre-listing, cross-venue, and free to run for Solana lending curators and token
issuers.

---

## What it measures

| Module | What you get | Sources |
|---|---|---|
| **Token search** | Look up a token by symbol or name, or paste its mint; only canonical mints open a preflight | Jupiter Token API |
| **Asset verification** | Mint existence, program (SPL/Token-2022), decimals, supply, mint & freeze authorities; non-mint addresses are classified (wallet, token account, program) | Solana JSON-RPC (Helius / public) |
| **Market structure** | Deduped pools per DEX, reserve liquidity, volumes, Parkinson realized volatility | CoinGecko Onchain (or keyless GeckoTerminal mirror) |
| **Holder concentration** | Top accounts vs onchain supply, entity labels, or CoinGecko's top-10 distribution share; limits stated plainly | CoinGecko Analyst, Helius/private RPC, or CoinGecko Onchain |
| **Executable capacity** | Live quotes at each ladder size — total execution cost vs sourced reference prices, route composition, worst-case output, failed/routeless runs shown | Jupiter Swap API v2 |
| **Assessment** | Deterministic findings + verdict, uncovered exposure, data-completeness ledger | Derived, provenance-tagged |

### Two quote lanes — labelled separately, never blended

- **Onchain DEX lane** — Jupiter `/swap/v2/build` (Metis routing): multi-AMM pool routes only.
  This is what DEX liquidity can actually execute.
- **Aggregated lane** — Jupiter `/swap/v2/order`: best price across engines, **may include RFQ
  market makers** (e.g. `router: "jupiterz"`). RFQ is market-maker inventory, not pool liquidity —
  the `router` field is surfaced so you always know which you're looking at.

### Boundaries, stated plainly

- Quotes are **point-in-time snapshots**; every row carries its timestamp.
- Capacity is **bounded by tested sizes**: if the largest tested size passes, the report says
  "capacity is at least this large; the true maximum was not tested and is unknown."
- Stablecoins are **never assumed to be $1** — USDC is priced from the same source as everything
  else, and its peg deviation is displayed.
- Reserve liquidity (pool TVL) and executable liquidity (quotes) are different numbers, always
  presented as such.
- Holder concentration is account-level: multiple accounts can be one entity. It is a floor, not
  an accusation.

---

## How CoinGecko API is used

CoinGecko is the market-evidence layer of every reading — not a decorative price lookup. All calls
run server-side; the key never reaches the browser. Responses are Zod-validated, cached, and carry
endpoint, plan and retrieval time in provenance shown beside the figures they describe.

| CoinGecko endpoint | What Depthline uses it for |
|---|---|
| `/onchain/networks/solana/tokens/{mint}/pools` | Pool discovery per venue: deduped reserves and 24h volume → market structure and the `reserve liquidity ≠ executable liquidity` finding |
| `/onchain/networks/solana/tokens/{mint}/info` | Honeypot flag, GT score, holder count and top-10 distribution share; identity fallback when Jupiter has no metadata |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | Up to 90 daily candles from the deepest pool → Parkinson realized volatility (≥5 usable candles required) |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | On Analyst plans: entity-labelled top holders (`wallet_tag`). Demo/keyless tiers skip the Analyst-only endpoint and fall back to Helius/RPC top accounts or the distribution share |

The adapter supports a keyed CoinGecko Pro/Analyst key (`COINGECKO_API_TIER=analyst`), a free Demo
key (`COINGECKO_API_TIER=demo`), and a keyless GeckoTerminal mirror fallback. Missing or failed
market reads become explicit data gaps in the report and UI — never estimated values. Attribution
is rendered in the footer and in per-datum source marks, per CoinGecko's attribution guide.

## How Solana is used

Depthline is read-only on Solana — no wallet, no signing, no transactions, no onchain writes.

- **Onchain verification** (`src/lib/providers/solana.ts`): JSON-RPC `getAccountInfo` with
  `jsonParsed` reads the mint account directly — program (SPL Token / Token-2022), decimals, supply,
  mint and freeze authorities — and classifies non-mint addresses (wallet, program, token account)
  so a pasted holder account points to its mint. Helius RPC when `HELIUS_API_KEY` is set, otherwise
  throttled public RPC with failover.
- **Concentration**: `getTokenLargestAccounts` + `getTokenSupply` (Helius or an explicit
  `SOLANA_RPC_URL`; public RPCs refuse `getTokenLargestAccounts`, so keyless deployments use
  CoinGecko's distribution share instead) compute top-5/top-10 shares against onchain supply from
  raw integer balances; account-level limits are stated wherever shown.
- **Executable Solana liquidity** (`src/lib/providers/jupiter.ts`): live Jupiter Swap API v2 quotes
  on Solana DEX routes — `/swap/v2/build` (Metis onchain AMM routing) and `/swap/v2/order`
  (aggregated lane, which may include RFQ market makers and is always labelled separately). Quote
  raw outputs are normalized with the verified mint decimals; raw swap instructions are discarded.
- **Solana address integrity**: every mint is validated as canonical 32-byte base58 via
  `@scure/base` at the client and server boundary, and JSON-RPC / Jupiter responses are
  Zod-validated before any calculation sees them.

---

## The interface

**The Sounding.** A hydrographer sounds a seabed by measuring depth at intervals; Depthline sounds a
market by quoting a sale at several sizes. Execution cost is drawn as depth: a shallow shelf where a
sale clears cheaply, the shelf break, and deep water past your limit. Every other surface sets that
picture up, explains it, or lets you take it with you. Day and night chart palettes, Archivo across
its width axis, a source mark on every number. See [docs/DESIGN.md](docs/DESIGN.md).

### Screenshots

| Landing | Workbench | Long-tail reading |
|---|---|---|
| ![Landing: search a mint or token by name, with an example reading](docs/screenshots/landing.png) | ![Workbench: the question as one sentence, the verdict, the depth profile, and the dossier](docs/screenshots/workbench.png) | ![Long-tail reading: partial cover, refined cliff, and every sounding](docs/screenshots/longtail-ladder.png) |

| Surface | Route |
|---|---|
| Landing: the question, a mint-or-name search field, and an example reading drawn on the real chart | `/` |
| Workbench: the asset, your question as one editable sentence, the reading, the dossier, every sounding | `/analyze/{mint}` |
| Method: every formula, unit, source and failure rule | `/method` |
| Search: ⌘K / Ctrl-K from any page — type a symbol or name, or paste a mint to run | everywhere |

Share links are **self-contained**: the whole reading is compressed into the URL fragment and never
sent to the server, so a link outlives the in-memory store. Print a reading for a governance memo
(it gets its own masthead), or export the soundings as CSV and the full reading as JSON.

## Quick start

Requires Node.js and pnpm (`packageManager` is pinned in `package.json`).

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # calculation + adapter suites (LIVE=1 pnpm test for live provider smoke)
pnpm e2e          # browser journeys (recorded providers, desktop + phone)
pnpm check        # lint + tests + build
```

Runs with **zero API keys** — keyless fallbacks, slower rate limits, fewer features. For the full
instrument, add free keys:

```bash
cp .env.example .env.local
```

| Key | Where | What it unlocks |
|---|---|---|
| `COINGECKO_API_KEY` (+ `COINGECKO_API_TIER=demo` for free `CG-` keys) | [coingecko.com/en/api](https://www.coingecko.com/en/api) | Keyed Onchain pools / info / OHLCV with higher quotas; Analyst adds entity-labelled top holders |
| `JUPITER_API_KEY` | [developers.jup.ag](https://developers.jup.ag) (free) | 2× quote rate (1 rps vs 0.5) — the ladder runs ~2× faster |
| `HELIUS_API_KEY` | [dashboard.helius.dev](https://dashboard.helius.dev) (free, 1M credits) | Reliable mint verification + onchain top-20 holder accounts |

All other variables (base URL and RPC overrides, `NEXT_PUBLIC_SITE_URL`, `REPORT_TTL_MS`,
`LOG_PROVIDER_CALLS`) are documented in [`.env.example`](.env.example). All are optional.

## End-to-end acceptance

```bash
pnpm dev --port 3111
BASE=http://localhost:3111 ./scripts/e2e-smoke.sh
```

The smoke script exercises invalid/unknown mints, onchain verification, market structure, a live
streaming ladder, report assembly, and share-report retrieval against a running instance.

## Deploy and operate

**Production: Vercel** — [https://depthline-delta.vercel.app](https://depthline-delta.vercel.app)
(project `depthline`, connected to this GitHub repository). Every push to `main` builds and promotes
automatically; pull requests get preview deployments. Manual deploy: `vercel --prod`.

Set environment variables in the Vercel project (Settings → Environment Variables), never in the
repo. `NEXT_PUBLIC_SITE_URL` is only needed for a custom domain — otherwise Vercel's production
domain is used for canonical/OG/robots URLs.

**Alternative: Cloudflare Workers** via `@opennextjs/cloudflare`:

```bash
wrangler login
wrangler secret put COINGECKO_API_KEY   # optional; same three provider keys
pnpm deploy:cf                          # = opennextjs-cloudflare build && wrangler deploy
pnpm preview:cf                         # local workerd preview
```

**Local production check:**

```bash
pnpm build && pnpm start
BASE=http://localhost:3000 ./scripts/e2e-smoke.sh
```

Runtime notes: routes use the Node.js runtime; the streaming ladder route allows 120s. The app is
stateless — provider cache and the TTL'd report store are in-memory per instance, which is why share
links embed the reading in the URL fragment. Upstream quotas and inbound per-IP limits are enforced
in `src/lib/rate.ts`. Only server code reads env (`src/lib/env.ts`, `server-only`); no key reaches
the client bundle. CoinGecko Analyst is the only optional paid input (labelled holders and deeper
history); every provider has a keyless degradation.

## Documentation

| Doc | Contents |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, topology, provider contracts, ladder execution, caching, report artifacts, domain model, runtime |
| [docs/API.md](docs/API.md) | Route surface, payloads, events, rate-limit policy |
| [docs/CALCULATIONS.md](docs/CALCULATIONS.md) | Every formula, unit, failure rule, verdict and provenance class |
| [docs/SECURITY.md](docs/SECURITY.md) | Keys, read-only posture, input validation, integrity and claim hygiene |
| [docs/DESIGN.md](docs/DESIGN.md) | Design system: themes, type, components, chart, states, accessibility |

## Attribution & terms

Market data: [CoinGecko](https://www.coingecko.com) (Onchain/GeckoTerminal coverage).
Quotes & reference prices: [Jupiter](https://jup.ag). Onchain facts: Solana RPC (Helius/public).
Attribution is rendered per datum in the UI and reports, as the CoinGecko free-tier terms require.

Analysis infrastructure, not financial advice. Read-only: no wallets, no transactions,
no onchain writes of any kind.

## Known limitations

- Account-level holder lists and entity labels need the CoinGecko Analyst key or Helius/an explicit
  private RPC. Public RPCs refuse `getTokenLargestAccounts`. Without either, the report uses
  CoinGecko's top-10 distribution share when available and says so; otherwise concentration is
  marked unavailable.
- Pool discovery reads the first page (up to 20 pools); a full page is reported as a lower bound on
  reserves/pools in the UI and findings.
- One ladder run ≈ 6–14 quotes; on the free Jupiter tier (1 rps) a run takes ~15–40 s, streamed
  progressively (keyless pacing is half that rate).
- The aggregated/RFQ lane is informational; capacity math uses the lane(s) you enable.
- CoinGecko historical OHLCV is capped at a 6-month window per call (Basic plan behavior).
- No saved accounts, no historical reruns, no multi-network (deliberate current scope).
