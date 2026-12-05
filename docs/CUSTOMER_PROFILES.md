# Customer Profiles — DEPTHLINE

Date: 2026-12-05 · No fabricated customers, demand, revenue or testimonials. Profiles
are derived from documented, verifiable workflows.

## 1. Primary ICP — "The independent curator"

**Who:** an individual or small team operating (or preparing) a Solana lending market
as a curator: Kamino market deployers, Jupiter Lend curators, Loopscale vault curators,
Save permissionless pool creators.

**Verified reality of this role:**
- Kamino documents the curator workflow in nine manual steps (plan market → add
  reserves → seed → set risk params → configure oracle → multisig → emergency council
  → alerting → open with low caps).
- The pre-launch checklist requires measuring price impact at expected liquidation
  sizes and checking token authorities — with no self-serve tool for unlisted assets.
- Jupiter Lend's debt caps are explicitly derived from "available liquidatable
  liquidity in a single session."
- Save's pool creators must *personally* ensure a liquidator exists for their token.

**What they need:** for a specific candidate token — executable sell capacity at the
sizes their exposure implies, under a stated impact constraint, with authority and
concentration red flags surfaced. Output they can paste into a proposal/multisig memo.

**Buyer map:** curator is both user and buyer (self-funded or via the market's
origination-fee revenue). Time-to-value expectation: minutes, not an engagement.

## 2. Primary ICP #2 — "The issuer seeking listing"

**Who:** token issuers driving their asset onto Solana credit markets (documented
examples: OnRe (ONyc), Etherfuse, Marinade, Hylo, Adrena, Zeus, Fragmetric, Oro,
Securitize/ACRED, Backed/xStocks, Remora). Venues' issuer flows (e.g. Loopscale
"reach out", Allez whitelabel) start with a conversation — meaning the issuer arrives
without numbers.

**What they need:** a self-produced, evidence-backed report proving their token can
support liquidation at the venue's required sizes (e.g. Allez's ≥$500K @ <2% bar), to
shortcut the BD/curator conversation and justify parameter asks.

**Why they buy:** listing is direct revenue; a credible capacity report accelerates it.

## 3. Secondary audiences

| Audience | Use case | Note |
|---|---|---|
| Risk teams at bigger curators (Gauntlet, Allez, Sentora) | Cross-check / data feed | They have models; we are a data + pre-screen layer, not their replacement |
| Liquidator operators | Pre-flight route + size check | Project 0's guide shows the manual version ("route exists?", "70-80% sizing") |
| DAO treasuries / research teams | Marketability memos on any long-tail token | Same engine, different framing |
| CEX/infra teams onboarding tokens | Liquidity quality screen | Adjacent, same data |

## 4. Who DEPTHLINE does NOT serve (deliberately)

- Core protocol risk desks with contracts (Gauntlet/Chaos/LlamaRisk buyers) — they
  need simulation and parameter recommendations, not a preflight screen.
- Retail token scanners/degen traders — different product, different data (Birdeye etc.).
- Liquidation *execution* (latency-sensitive; requires streaming infra, not REST).

## 5. Monetization hypothesis (post-hackathon)

1. Per-report for issuers (one-shot value) → 2. subscription/API for curators
(screening many tokens) → 3. embedded capacity data for venues/liquidators.
Price anchoring: the service it replaces (Allez whitelabel assessment) starts at
contact-sales scale; the data it needs (Analyst API) costs $129/mo — implying a
 viable margin at $50–200/mo tooling price points. No revenue is claimed today.
