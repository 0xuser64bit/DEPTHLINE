# Demo script (4 minutes)

## Setup before recording
- Figures in quotes are illustrative — markets move. Read the live on-screen values;
  never read numbers from this script.
- Open the live deployment (https://depthline-delta.vercel.app) or `pnpm dev`.
- Three tabs ready: JUP (liquid), WIF (mid), swarms (long-tail). A pre-warmed tab
  makes the first quote land faster; keyless pacing is ~2.1 s per quote.
- Optional: `COINGECKO_API_KEY`, `JUPITER_API_KEY`, `HELIUS_API_KEY` in the
  deployment environment for labelled holders, 2× quote rate and reliable RPC.
  Without them the product still runs honestly — quotes, pools, volatility and
  CoinGecko's top-10 holder distribution all work keyless.
- Screen 1440×900; dark room — the product is dark-native. Night chart is one click
  on the header toggle.

## Script

**0:00 — The question (landing).**
"An oracle tells you what a token is worth. It says nothing about whether a defaulted
position can be sold. Kamino's own pre-launch checklist requires measuring price impact
at the expected liquidation size. Until now, that was consulting work. DEPTHLINE makes
it self-serve."

Type "swarms" in the field and pick the live match — or paste the mint, or click the
preset. Mention that the search returns live Jupiter matches and only canonical mints
open a preflight.

**0:30 — Verification + market structure.**
"Onchain facts first: program, decimals, supply, mint and freeze authorities — read
from Solana RPC and verifiable on any explorer. Market structure: deduped pools by
venue, reserves, 24-hour volume and Parkinson realized volatility from daily candles.
Every number carries its source mark — onchain, CoinGecko, Jupiter, calculated, or my
own input."

**1:00 — Configure the decision.**
"Now the decision: the exposure that might need liquidation, the asset the sale
receives, and the total execution cost I'll accept. Sizes, lanes and slippage sit one
disclosure below; the ladder auto-fits to the observed pool reserves."

Click **Run preflight**.

**1:15 — The signature moment.**
"Every rung is a live quote — not a reserve estimate. Watch them land on the profile
and in the table as each one arrives. Near the shelf the sale clears cheaply; past my
limit the cost falls into deep water. When the cliff appears, the engine bisects the
boundary and pins the largest sale that still fits."

Point at the chart: "Cost against size, your limit drawn across it — that curve is the
whole story. Blue is executable; magenta is where the economics break. Whatever the
market didn't absorb at my limit stays uncovered."

**2:15 — The assessment.**
"No score. Deterministic findings, each with its evidence: execution cost and routes
across venues; freeze and mint authority checked; holder concentration from the top
accounts onchain — or CoinGecko's top-10 distribution when no account snapshot is
available — always labelled as account-level evidence, a floor and not an accusation;
reserves and executable capacity shown as the different numbers they are; USDC priced
from the live feed, never assumed to be a dollar."

**2:45 — Why it's different (compare JUP).**
Open JUP with the same question (or press ⌘K and type a token name). "Same exposure:
JUP clears the whole sale within the limit. Same question, opposite answer — that's
the product."

**3:15 — Data infrastructure.**
"CoinGecko's long-tail coverage is the evidence base — pool discovery, OHLCV history,
holder distribution; the Analyst tier unlocks entity-labelled holders, and Helius
provides the onchain top-account snapshot here. Jupiter provides executable quotes and
reference prices: the onchain lane is Metis routing only, and the aggregated lane is
labelled separately, because RFQ market-maker inventory is not pool liquidity.
Read-only throughout — no wallet, no transactions, ever."

**3:45 — Close.**
"Run it before every listing decision. Re-run it when markets move. Copy the link — the
whole reading travels in the URL — print it, or export JSON and CSV for your proposal.
DEPTHLINE: know whether an asset can actually be liquidated — before it backs your
capital."

## Recording checklist
- [ ] 1080p or 1440p, 60fps, mic level checked
- [ ] Three tokens pre-loaded in tabs (JUP / WIF / swarms); the swarms tab pre-warmed
- [ ] Search by name once (landing or ⌘K) and show the live matches
- [ ] Do NOT edit any numbers in post; the data is live
- [ ] Hover a provenance badge on screen at least once
- [ ] Show one export (Copy link or JSON) and the printed masthead if time allows
- [ ] End on the JUP vs swarms contrast (the demo's thesis)
- [ ] CoinGecko attribution visible on screen (footer)
