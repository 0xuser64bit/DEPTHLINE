# Demo script (4 minutes)

## Setup before recording
- Narration figures below are from the rehearsal run — markets move, so point at
  the live on-screen values while recording rather than reading these numbers.
- `pnpm dev` (or deployed Workers URL)
- Have three tabs ready: JUP (liquid), WIF (mid), swarms (long-tail)
- Optional: run `COINGECKO_API_KEY` with the hackathon Analyst key so holders render
- Screen size 1440×900; dark room — the product is dark-native

## Script

**0:00 — The question (landing).**
"Lending markets admit collateral based on oracles. Oracles measure what a token is worth —
not whether a defaulted position can actually be sold. Kamino's own pre-launch checklist
requires measuring price impact at the expected liquidation size. Until now, that measurement
was consulting work. DEPTHLINE makes it self-serve."

Type the swarms mint (or click the preset).

**0:30 — Verification + market structure.**
"First, onchain facts: SPL token, 6 decimals, no freeze authority, no mint authority — from the
chain itself, verifiable on any explorer. Market structure: 20 pools, $1.4M reserve liquidity,
142% annualized realized volatility. Every number carries a provenance badge — onchain,
CoinGecko, Jupiter, derived, or my own assumption."

**1:00 — Configure the decision.**
"Now the decision: I'm considering $50,000 of exposure backed by this token, unwinding into
USDC, and I would tolerate 5% total execution cost at liquidation. The ladder auto-fits to the
observed liquidity."

Click **Quote liquidation ladder**.

**1:15 — The signature moment.**
"Each rung is a live quote — not a reserve estimate. Watch the rows land: at $100 the cost is
near zero; by the upper rungs it's over 5% — past my constraint. The engine then bisects the boundary
adaptively: $12,600... $15,800... $19,900 — the largest sale that still fits."

Point at the chart: "The curve against the constraint line is the whole story. The shaded region
is executable; the red points are where liquidation economics break. For this $50k exposure,
$30,100 is uncovered."

**2:15 — The assessment.**
"No scores. Deterministic findings with evidence: execution spread across eight venues;
freeze authority checked; holder concentration honestly marked unavailable without the
Analyst key; reserve liquidity vs executable capacity — deliberately different numbers; USDC
priced at $0.9994, not assumed to be a dollar. The verdict: partial capacity."

**2:45 — Why it's different (compare JUP).**
Open JUP with the same scenario. "Same $50k exposure: JUP liquidates fully at half a percent.
That contrast — same question, opposite answer — is the product."

**3:15 — Data infrastructure.**
"CoinGecko's long-tail coverage is the evidence base — pool discovery, OHLCV history, holder
labels; the hackathon Analyst tier unlocks the holder module. Jupiter provides the executable
quotes; the onchain lane is Metis routing only, and the aggregated lane is labeled separately
because RFQ market-maker inventory is not pool liquidity. All read-only — no wallet, no
transactions, ever."

**3:45 — Close.**
"Built to be run before every listing decision, and re-run when markets move. Export the
report, paste it into your market proposal. DEPTHLINE: know whether an asset can actually be
liquidated — before it backs your capital."

## Recording checklist
- [ ] 1080p or 1440p, 60fps, mic level checked
- [ ] Three tokens pre-loaded in tabs (JUP / WIF / swarms)
- [ ] Ladder run pre-warmed once so quotas are hot (rates cached)
- [ ] Do NOT edit any numbers in post; the data is live
- [ ] Show provenance badges hover at least once
- [ ] End on the JUP vs swarms contrast (the demo's thesis)
- [ ] Mention CoinGecko attribution on screen (attribution footer visible)
