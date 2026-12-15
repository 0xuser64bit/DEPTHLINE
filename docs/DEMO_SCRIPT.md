# Demo script (4 minutes)

## Setup before recording
- Figures below are from the rehearsal run — markets move. Point at the live on-screen
  values while recording; don't read these numbers.
- `pnpm dev` (or the deployed Workers URL)
- Three tabs ready: JUP (liquid), WIF (mid), swarms (long-tail)
- Optional: `COINGECKO_API_KEY` with the hackathon Analyst key so holders render
- Screen 1440×900; dark room — the product is dark-native

## Script

**0:00 — The question (landing).**
"An oracle tells you what a token is worth. It says nothing about whether a defaulted
position can be sold. Kamino's own pre-launch checklist requires measuring price impact
at the expected liquidation size. Until now, that was consulting work. DEPTHLINE makes
it self-serve."

Type "swarms" in the field and pick the live match — or paste the mint, or click the preset.

**0:30 — Verification + market structure.**
"Onchain facts first: SPL token, 6 decimals, no freeze authority, no mint authority —
verifiable on any explorer. Market structure: 20 pools, $1.4M in reserves, 142%
annualized realized volatility. Every number carries its source — onchain, CoinGecko,
Jupiter, derived, or my own input."

**1:00 — Configure the decision.**
"Now the decision: $50,000 of exposure backed by this token, unwinding into USDC, and
I'll accept 5% total execution cost at liquidation. The ladder auto-fits to observed
liquidity."

Click **Quote liquidation ladder**.

**1:15 — The signature moment.**
"Every rung is a live quote — not a reserve estimate. Watch them land: near zero at
$100; past 5% at the top — beyond my limit. The engine then bisects the boundary:
$12,600… $15,800… $19,900 — the largest sale that still fits."

Point at the chart: "Cost against size, your limit drawn across it — that curve is the
whole story. Shaded is executable; red is where the economics break. For this $50k
exposure, $30,100 stays uncovered."

**2:15 — The assessment.**
"No score. Deterministic findings, each with its evidence: execution spread across
eight venues; freeze authority checked; holder concentration from CoinGecko's top-10
distribution, labelled as a distribution rather than an account list; reserves and
executable capacity shown as the different numbers they are; USDC priced at $0.9994,
never assumed to be a dollar. Verdict: partial capacity."

**2:45 — Why it's different (compare JUP).**
Open JUP with the same scenario. "Same $50k exposure: JUP liquidates in full at half a
percent. Same question, opposite answer — that's the product."

**3:15 — Data infrastructure.**
"CoinGecko's long-tail coverage is the evidence base — pool discovery, OHLCV history,
holder labels; the hackathon Analyst tier unlocks the holder module. Jupiter provides
the executable quotes: the onchain lane is Metis routing only, and the aggregated lane
is labelled separately, because RFQ market-maker inventory is not pool liquidity.
Read-only throughout — no wallet, no transactions, ever."

**3:45 — Close.**
"Run it before every listing decision. Re-run it when markets move. Export the report,
paste it into your proposal. DEPTHLINE: know whether an asset can actually be
liquidated — before it backs your capital."

## Recording checklist
- [ ] 1080p or 1440p, 60fps, mic level checked
- [ ] Three tokens pre-loaded in tabs (JUP / WIF / swarms)
- [ ] Ladder run pre-warmed once so quotas are hot (rates cached)
- [ ] Do NOT edit any numbers in post; the data is live
- [ ] Hover a provenance badge on screen at least once
- [ ] End on the JUP vs swarms contrast (the demo's thesis)
- [ ] CoinGecko attribution visible on screen (footer)
