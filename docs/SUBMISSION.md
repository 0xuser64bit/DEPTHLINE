# Submission — Long Tail (CoinGecko API × Superteam)

## Track (one project, one track)

**Long Tail: Trading & Financial Markets with CoinGecko Data**

**Live app:** https://depthline-delta.vercel.app
**Public repo:** https://github.com/0xuser64bit/DEPTHLINE

**Deadline:** 15 Dec 2026, 23:59 UTC (submit on Superteam Earn before then — winners
announced 22 Dec 2026).

Track listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/
Hackathon page: https://superteam.fun/earn/hackathon/long-tail

## Ready-to-paste form answers

**Project name**
Depthline

**One-line pitch**
Collateral preflight for Solana lending: can this token actually be liquidated at the size your
exposure implies, at an execution cost you can accept?

**What role does CoinGecko API play in your project?**
CoinGecko's Onchain API is the market-evidence layer of every reading. `/onchain/networks/solana/tokens/{mint}/pools`
provides venue-level pool discovery, deduped reserves and 24h volume; `/tokens/{mint}/info` provides
the honeypot flag, GT score, holder count and top-10 distribution share; `/pools/{pool}/ohlcv/day`
provides daily candles for Parkinson realized volatility; and `/tokens/{mint}/top_holders` is wired
for Analyst plans to add entity-labelled holders (the current free Demo key skips that Analyst-only
endpoint and falls back to Helius onchain top accounts / the distribution share). Every datum carries
its CoinGecko source, plan and retrieval time in provenance, with attribution rendered in the app and
README. Missing or failed market reads become explicit data gaps — never estimated values.

**How does your project use Solana?**
Depthline is a read-only Solana analysis instrument. It reads mint accounts via Solana JSON-RPC
(`getAccountInfo` jsonParsed) to verify program, decimals, supply and mint/freeze authorities;
`getTokenLargestAccounts` + `getTokenSupply` on Helius compute top-5/top-10 holder concentration
against onchain supply; and Jupiter Swap API v2 provides live executable quotes against Solana DEX
liquidity (Metis onchain routing, with a separately labelled aggregated/RFQ lane). Every mint is
validated as a canonical 32-byte base58 address; no wallet connection, signing, or transaction is
ever created.

**Team members' X handles**
Fill in your own X handle(s).

**Any feedback on building with Coingecko API?** (optional)
Optional.

## Deliverables checklist

- [x] Public GitHub repo with full source, tests and docs
- [x] Live deployed app on Vercel (no login, no wallet, works keyless and with keys configured)
- [x] README: setup steps, `.env.example`, "How CoinGecko API is used", "How Solana is used",
      3 screenshots, attribution
- [x] CoinGecko data attributed in UI footer and per-datum source marks
- [x] Own rules/verdicts labelled in the UI as Depthline's, not CoinGecko fields
- [ ] Demo video **up to 3 minutes** (YouTube / Loom / X, public link) — follow `docs/DEMO_SCRIPT.md`
- [ ] Submit the Superteam Earn form above before 15 Dec 23:59 UTC

## Demo video flow (≤ 3 minutes)

1. **0:00** — The question (landing). Type `swarms`, pick the live match.
2. **0:30** — Verification + market structure: Helius mint facts, CoinGecko pools/volume/volatility.
3. **0:55** — Configure exposure/limit; run the preflight (streamed quotes).
4. **1:15** — The signature moment: soundings land, cliff refinement pins capacity, uncovered amount.
5. **1:50** — Findings with evidence and provenance; USDC priced from live feed.
6. **2:15** — Compare JUP (or search by name with ⌘K): opposite answer, same question.
7. **2:40** — Data infra + close: CoinGecko + Jupiter + Solana RPC, read-only, share/print/export.

## Submission rules to respect

- One project, one track (Trading & Financial Markets).
- Project built during the hackathon: first commit 5 Dec 2026, inside the 1–15 Dec window.
- CoinGecko API must be core (it is: pools, info, OHLCV, holders/distribution drive the report).
- Never commit real API keys — `.env*` is gitignored; secrets live only in Vercel env vars.
- No fabricated results or numbers: the app, screenshots and tests use live data or clearly
  labelled illustrative examples.
