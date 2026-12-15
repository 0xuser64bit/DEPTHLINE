# Demo script (under 3 minutes — hard cap for submission)

## Setup before recording
- Open the live deployment: https://depthline-delta.vercel.app (or `pnpm dev`).
- Use a 1440×900 or 1440×1080 viewport, 60 fps. Click the header toggle to **night chart**
  (or stay on day chart — both are intentional).
- Pre-warm the **swarms** tab once so pools/holders are cached; keep **JUP** ready in a second tab.
- Read the live on-screen values; do not read figures from this script.
- Production env has Jupiter (free key), CoinGecko (Demo key), Helius (free key). The product
  still works keyless, honestly degraded.

## Script (target 2:45)

**0:00 — The question (landing).**
"An oracle tells you what a token is worth. It says nothing about whether a defaulted position can
be sold. Kamino's pre-launch checklist requires measuring price impact at the expected liquidation
size — until now that was consulting work or tools for already-listed tokens. Depthline makes it
self-serve."

Type `swarms` in the hero field. "Search any Solana token by name or symbol — live matches from
Jupiter, and only canonical mints open a preflight." Pick **swarms**.

**0:25 — Verified facts + market structure.**
"Onchain first: mint program, decimals, supply, mint and freeze authorities, read from Solana RPC
through Helius and verifiable on any explorer. Then the market: pools deduped by venue from
CoinGecko Onchain — reserves, 24-hour volume and realized volatility from daily candles. Every
number carries its source."

**0:50 — Configure the question.**
"Here is the decision: $50,000 of exposure that may need liquidation into USDC, and I'll accept 5%
total execution cost. Sizes, lanes and slippage sit in one disclosure; the ladder fits observed
liquidity." Click **Run preflight**.

**1:10 — The signature moment (live quotes).**
"Every rung is a live Jupiter quote, not a reserve estimate — watch them land on the profile and in
the table as they arrive. Near the shelf, selling is cheap. Past my limit, the line falls into deep
water. When the cliff appears, the engine bisects the boundary and pins the largest sale that still
clears my limit — while the rest of the $50,000 stays uncovered."

**1:45 — The assessment.**
"No score. Depthline's own fixed rules over the evidence: routes across venues, authority checks,
holder concentration from the top onchain accounts — labelled as account-level, a floor not an
accusation — reserves versus executable capacity, and USDC priced from the live feed, never assumed
to be a dollar."

**2:10 — Same question, opposite answer (JUP).**
Open the **JUP** tab and run the same question. "JUP clears the full exposure inside the limit.
Same question, opposite answer — that's the product. Here the dossier shows the top holder accounts,
and the verdict says covered." Optionally press ⌘K / Ctrl-K to show search from anywhere.

**2:35 — Data + close.**
"CoinGecko Onchain supplies pools, token info, OHLCV and holder distribution; Jupiter supplies
executable quotes on two clearly separated lanes — onchain DEX routing and aggregated/RFQ;
Solana RPC verifies the asset and holders. Read-only throughout — no wallet, no transactions."
Copy the link or show Print / CSV / JSON briefly. "Run it before every listing decision. Depthline:
know whether an asset can actually be liquidated before it backs your capital."

## Recording checklist
- [ ] Video length **≤ 3:00** (submission hard limit)
- [ ] 1080p/1440p, 60 fps, mic checked, no background noise
- [ ] Show search by name (landing or ⌘K), one full swarms run, one JUP comparison
- [ ] Hover one provenance mark; show source marks and CoinGecko attribution in footer
- [ ] Show one export/share action (Copy link, print or JSON) if time allows
- [ ] Do NOT edit numbers in post — data is live
- [ ] Upload to YouTube (unlisted/public with link), Loom or X; verify link opens logged-out
