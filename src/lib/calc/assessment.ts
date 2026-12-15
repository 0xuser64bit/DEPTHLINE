/**
 * Assessment (docs/CALCULATIONS.md §9) — structured deterministic findings.
 * No composite score. No recommendations on LTV. Facts + labeled limitations.
 */
import type {
  CapacityResult,
  Concentration,
  Engine,
  Finding,
  MarketQuality,
  MintVerification,
  Provenance,
  ReferencePrice,
  Scenario,
  TokenIdentity,
  Verdict,
} from "@/lib/types";
import { formatPct, formatUsd } from "./amount";
import { plural } from "@/lib/plural";

export interface AssessmentInput {
  scenario: Scenario;
  mint: MintVerification;
  token: TokenIdentity | null;
  prices: ReferencePrice[];
  market: MarketQuality | null;
  concentration: Concentration | null;
  capacity: CapacityResult;
}

// Well-known USD stablecoin mints on Solana (USDC, USDT, USD1, USDS, PYUSD).
// Membership only controls whether a peg-deviation finding is emitted;
// the price itself is always sourced, never assumed to be $1.
const STABLES = new Set([
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  "USD1ttGY1N17NEEHLmELoay2ftB8cWjN67dwMrMuezD",
  "8UgfAForarCnNTo9tEefG3JqTu1vsUtxRLYWVVCprJPG",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaBJMNbtUvTmmq6",
  "5oEDrDkbNK7sD2E8ukDJKPGACL2uZmgCcRtfnK27dTTB",
]);

/** Actual Jupiter tier for provenance — never claim "free-key" keylessly. */
function jupPlan(i: AssessmentInput): "free-key" | "keyless" {
  return i.prices.find((p) => p.plan)?.plan ?? "keyless";
}

/** The Jupiter endpoint a lane actually quoted through. */
function laneEndpoint(engine: Engine): "/swap/v2/build" | "/swap/v2/order" {
  return engine === "aggregated-rfq" ? "/swap/v2/order" : "/swap/v2/build";
}

export function assess(i: AssessmentInput): { findings: Finding[]; verdict: Verdict } {
  const findings: Finding[] = [];
  const { capacity, scenario, mint, concentration, market } = i;
  const quotedRows = capacity.rows.filter((r) => r.status === "quoted");
  const failedRows = capacity.rows.filter((r) => r.status === "failed");
  const noRouteRows = capacity.rows.filter((r) => r.status === "no_route");
  const maxPass = capacity.maxObservedPassingUsd;
  // Largest tested size passing in ANY enabled lane (rows are per-engine;
  // the previous last-row check depended on engine sort order).
  const largestSize = capacity.rows.length ? capacity.rows[capacity.rows.length - 1].sizeUsd : null;
  const largestPassing =
    largestSize !== null &&
    capacity.rows.some(
      (r) => r.sizeUsd === largestSize && r.status === "quoted" && (r.shortfallPct ?? Infinity) <= scenario.impactConstraintPct,
    );

  // ---- verdict -------------------------------------------------------------
  let verdict: Verdict;
  if (quotedRows.length === 0 && noRouteRows.length > 0 && failedRows.length === 0) {
    verdict = "no_executable_route";
  } else if (quotedRows.length === 0) {
    verdict = "insufficient_data";
  } else if (maxPass === null) {
    verdict = "capacity_insufficient";
  } else if (largestPassing) {
    verdict = maxPass >= scenario.exposureUsd ? "capacity_sufficient" : "capacity_unknown";
  } else if (maxPass >= scenario.exposureUsd) {
    verdict = "capacity_sufficient";
  } else if (maxPass > 0) {
    verdict = "capacity_partial";
  } else {
    verdict = "capacity_insufficient";
  }

  // ---- capacity findings -----------------------------------------------------
  if (verdict === "no_executable_route") {
    const attemptedAt = capacity.rows[capacity.rows.length - 1]?.quoteAt ?? Date.now();
    findings.push({
      id: "capacity.no-route",
      severity: "flag",
      title: "No executable route",
      body: "Jupiter returned no viable route to the debt asset at any tested size. Listed today, this token would have no observed path to liquidation.",
      evidence: [
        { label: "tested sizes", provenance: { kind: "user" }, value: capacity.rows.map((r) => formatUsd(r.sizeUsd, 0)).join(", ") },
        ...scenario.engines.map((engine) => ({
          label: scenario.engines.length > 1 ? `routes requested (${engine === "onchain-dex" ? "onchain DEX" : "aggregated"})` : "routes requested",
          provenance: { kind: "jupiter" as const, endpoint: laneEndpoint(engine), plan: jupPlan(i), retrievedAt: attemptedAt },
        })),
      ],
    });
  } else if (quotedRows.length > 0) {
    const shortfallAt = (usd: number) => quotedRows.find((r) => r.sizeUsd === usd);
    const cliff = capacity.cliffIndex !== null ? capacity.rows[capacity.cliffIndex] : null;
    findings.push({
      id: "capacity.observed",
      severity: maxPass !== null && maxPass >= scenario.exposureUsd ? "info" : maxPass ? "caution" : "flag",
      title:
        maxPass === null
          ? "No tested size cleared your constraint"
          : maxPass >= scenario.exposureUsd
            ? `Capacity covers your ${formatUsd(scenario.exposureUsd, 0)} exposure`
            : `${formatUsd(maxPass, 0)} saleable of ${formatUsd(scenario.exposureUsd, 0)} required`,
      body:
        maxPass === null
          ? `Every quote cost more than your ${scenario.impactConstraintPct}% limit.`
          : `${
              capacity.boundNote
                ? `${capacity.boundNote}.`
                : `The largest sale that stayed within ${scenario.impactConstraintPct}% is ${formatUsd(maxPass, 0)}.`
            } Quotes are a snapshot of current conditions, not a guarantee.`,
      evidence: [
        { label: "exposure", provenance: { kind: "user" }, value: formatUsd(scenario.exposureUsd, 0) },
        { label: "limit", provenance: { kind: "user" }, value: `≤ ${scenario.impactConstraintPct}% execution cost` },
        shortfallAt(scenario.exposureUsd)
          ? {
              label: `cost at ${formatUsd(scenario.exposureUsd, 0)}`,
              provenance: { kind: "derived", spec: "CALCULATIONS.md §3" },
              value: formatPct(shortfallAt(scenario.exposureUsd)!.shortfallPct),
            }
          : {
              label: `cost at ${formatUsd(scenario.exposureUsd, 0)}`,
              provenance: { kind: "unavailable", reason: "exposure size was not among the tested rungs" },
              value: "not tested",
            },
      ],
    });
    if (cliff && cliff.status !== "quoted") {
      findings.push({
        id: "capacity.cliff-failed",
        severity: "caution",
        title: `No quote at ${formatUsd(cliff.sizeUsd, 0)}`,
        body: `The first size beyond the passing range couldn’t be quoted (${cliff.error ?? "upstream failure"}). Capacity above ${formatUsd(maxPass ?? 0, 0)} is unknown.`,
        evidence: [
          {
            label: "quote attempt",
            provenance: { kind: "jupiter", endpoint: laneEndpoint(cliff.engine), plan: jupPlan(i), retrievedAt: cliff.quoteAt },
          },
        ],
      });
    }
    // route composition evidence
    const routeLabels = new Set(quotedRows.flatMap((r) => (r.legs ?? []).map((l) => l.label)));
    const rfqPresent = quotedRows.some((r) => r.engine === "aggregated-rfq" && r.router && r.router !== "metis");
    if (routeLabels.size > 0) {
      findings.push({
        id: "capacity.routes",
        severity: "info",
        title: `Routes span ${routeLabels.size} ${routeLabels.size === 1 ? "venue" : "venues"}`,
        body: `Routes used: ${[...routeLabels].join(", ")}.${rfqPresent ? " The aggregated lane may include RFQ market-maker inventory (router ≠ metis) — labelled separately, never counted as pool liquidity." : ""}`,
        evidence: [{ label: "quote legs", provenance: { kind: "derived", spec: "CALCULATIONS.md §3" } }],
      });
    }
  }
  if (failedRows.length > 0) {
    findings.push({
      id: "capacity.failed-rows",
      severity: "caution",
      title: `${failedRows.length} of ${capacity.rows.length} quotes failed upstream`,
      body: "Excluded from capacity and shown in the ladder. Usually rate limits or upstream instability — re-run to retry.",
      evidence: [{ label: "errors", provenance: { kind: "unavailable", reason: "upstream failure" }, value: failedRows.map((r) => `${formatUsd(r.sizeUsd, 0)}: ${r.error ?? "?"}`).join("; ") }],
    });
  }

  // ---- authority findings ------------------------------------------------------
  if (mint.freezeAuthority) {
    findings.push({
      id: "authority.freeze",
      severity: "caution",
      title: "Freeze authority present",
      body: `${mint.freezeAuthority} can freeze transfers — a direct liquidation blocker. Onchain fact, not a judgment: identify the controller before admitting this as collateral.`,
      evidence: [{ label: "freeze authority", provenance: mint.provenance, value: mint.freezeAuthority }],
    });
  } else {
    findings.push({
      id: "authority.freeze-none",
      severity: "info",
      title: "No freeze authority",
      body: "No authority can freeze this token. Verified onchain.",
      evidence: [{ label: "mint verification", provenance: mint.provenance }],
    });
  }
  if (mint.mintAuthority) {
    findings.push({
      id: "authority.mint",
      severity: "caution",
      title: "Mint authority present",
      body: `${mint.mintAuthority} can expand supply and dilute collateral value. Standard admission check — confirm who holds it.`,
      evidence: [{ label: "mint authority", provenance: mint.provenance, value: mint.mintAuthority }],
    });
  }
  if (i.token?.honeypot) {
    findings.push({
      id: "authority.honeypot",
      severity: "flag",
      title: "CoinGecko flags this token as a honeypot",
      body: "Sells may be blocked. Verify independently before any collateral use.",
      evidence: [{ label: "is_honeypot", provenance: i.token.provenance, value: "true" }],
    });
  }

  // ---- concentration ---------------------------------------------------------
  if (concentration && concentration.accounts.length > 0) {
    const top5 = concentration.top5SharePct ?? 0;
    findings.push({
      id: "concentration.top5",
      severity: top5 > 50 ? "caution" : "info",
      title: `Top 5 accounts hold ${formatPct(top5, 1)}`,
      body: `Top token accounts vs verified supply. One entity can control many accounts, and vault/exchange custody isn’t separated — read this as a floor on concentration, not an accusation.`,
      evidence: [
        { label: "basis", provenance: concentration.provenance, value: concentration.basis },
        ...(concentration.accounts[0]
          ? [{ label: "largest account", provenance: concentration.provenance, value: `${formatPct(concentration.accounts[0].sharePct, 1)}` }]
          : []),
      ],
    });
  } else if (concentration && concentration.top10SharePct !== null) {
    // Distribution basis: a share without accounts. The bar is the top-5
    // rule's (more than half the supply) applied to the ten largest, which is
    // the stricter reading of the coarser number.
    const top10 = concentration.top10SharePct;
    findings.push({
      id: "concentration.top10",
      severity: top10 > 50 ? "caution" : "info",
      title: `Top 10 holders hold ${formatPct(top10, 1)}`,
      body: `CoinGecko’s holder distribution, not an account list: exchange, vault and custody wallets count as holders, and one entity can hold several. Read it as a guide to concentration, not an accusation.`,
      evidence: [
        { label: "top 10 share", provenance: concentration.provenance, value: formatPct(top10, 1) },
        ...(concentration.holderCount != null
          ? [{ label: "holders", provenance: concentration.provenance, value: concentration.holderCount.toLocaleString("en-US") }]
          : []),
      ],
    });
  } else {
    findings.push({
      id: "concentration.missing",
      severity: "caution",
      title: "Holder concentration unavailable",
      body: "No holder data was retrievable — CoinGecko’s distribution was not reported for this token or could not be read when the reading was taken, its holder list needs an Analyst plan, and an onchain snapshot needs a Helius key or private RPC. Concentration can’t be assessed in this report.",
      evidence: [{ label: "source status", provenance: { kind: "unavailable", reason: "no holder source available" } }],
    });
  }

  // ---- market quality ---------------------------------------------------------
  if (market) {
    const poolsTruncated = market.dataGaps.includes("pool-list-truncated-to-first-page");
    if (market.totalReserveUsd > 0) {
      findings.push({
        id: "market.reserve-vs-executable",
        severity: "info",
        // A full first page of pools means more exist: the total is a floor.
        title: poolsTruncated
          ? `Reserve liquidity at least ${formatUsd(market.totalReserveUsd, 0)}, across ${market.pools.length}+ pools`
          : `Reserve liquidity ${formatUsd(market.totalReserveUsd, 0)} across ${market.pools.length} ${market.pools.length === 1 ? "pool" : "pools"}`,
        body: `Pool reserves are TVL, not a sale price. The ladder above is the executable measure — reserves routinely overstate what’s sellable at size.${poolsTruncated ? " Only the largest pools were listed; smaller ones are not in this total." : ""}`,
        evidence: [
          { label: "pool discovery", provenance: market.pools[0]?.provenance ?? { kind: "unavailable", reason: "no pools" } },
        ],
      });
      if (market.totalReserveUsd < scenario.exposureUsd) {
        findings.push({
          id: "market.reserve-under-exposure",
          severity: "flag",
          title: "Reserves below your exposure",
          body: `Deduped pool reserves (${formatUsd(market.totalReserveUsd, 0)}) sit below the required sale (${formatUsd(scenario.exposureUsd, 0)}). Executable capacity will be lower.`,
          evidence: [
            { label: "reserves", provenance: { kind: "derived", spec: "CALCULATIONS.md §5 pool-set dedupe" }, value: formatUsd(market.totalReserveUsd, 0) },
            { label: "exposure", provenance: { kind: "user" }, value: formatUsd(scenario.exposureUsd, 0) },
          ],
        });
      }
    }
    if (market.volatility.annualizedParkinson !== null) {
      const v = market.volatility.annualizedParkinson;
      findings.push({
        id: "market.volatility",
        severity: v > 2 ? "caution" : "info",
        title: `Realized volatility ≈ ${formatPct(v * 100, 0)} (annualized)`,
        body: `Parkinson estimate from ${plural(market.volatility.candleCount, "daily candle")} over ${plural(market.volatility.windowDays, "day")}, in the most liquid pool.`,
        evidence: [{ label: "daily candles", provenance: market.volatility.provenance }],
      });
    } else if (market.dataGaps.includes("ohlcv-unavailable")) {
      findings.push({
        id: "market.volatility-missing",
        severity: "caution",
        title: "Volatility couldn’t be read",
        body: "The daily OHLCV read failed when this reading was taken (CoinGecko’s keyless service may have been rate-limited), so volatility is unknown, not low. Run again to include it.",
        evidence: [{ label: "daily candles", provenance: market.volatility.provenance }],
      });
    } else {
      findings.push({
        id: "market.volatility-missing",
        severity: "caution",
        title: "Not enough history for volatility",
        body: "Fewer than 5 usable daily candles. Behavior can’t be characterized.",
        evidence: [{ label: "daily candles", provenance: market.volatility.provenance }],
      });
    }
  } else {
    findings.push({
      id: "market.missing",
      severity: "caution",
      title: "No pool data retrieved",
      body: "Reserves and pool composition are unknown. Capacity here is measured from live quotes only.",
      evidence: [{ label: "source status", provenance: { kind: "unavailable", reason: "coingecko/gt unavailable" } }],
    });
  }

  // ---- stablecoin peg ---------------------------------------------------------
  const debtPrice = i.prices.find((p) => p.mint === scenario.debtMint);
  if (debtPrice && STABLES.has(scenario.debtMint)) {
    const dev = Math.abs(debtPrice.usdPrice - 1) * 100;
    findings.push({
      id: "peg.debt",
      severity: dev > 0.5 ? "caution" : "info",
      title: `Debt asset reference price ${debtPrice.usdPrice.toFixed(4)} (peg deviation ${dev.toFixed(2)}%)`,
      body: "Stablecoins are priced, never assumed at $1. Output is valued at the sourced price at quote time — peg drift moves the effective cost.",
      evidence: [
        {
          label: "price source",
          provenance:
            debtPrice.source === "jupiter-price-v3"
              ? ({ kind: "jupiter", endpoint: "/price/v3", plan: debtPrice.plan ?? "keyless", retrievedAt: debtPrice.retrievedAt } as Provenance)
              : ({ kind: "coingecko", endpoint: "/onchain/.../tokens/{mint}", plan: "analyst", retrievedAt: debtPrice.retrievedAt } as Provenance),
          value: `$${debtPrice.usdPrice.toFixed(4)}`,
        },
      ],
    });
  }

  return { findings, verdict };
}
