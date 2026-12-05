/**
 * Assessment (docs/CALCULATIONS.md §9) — structured deterministic findings.
 * No composite score. No recommendations on LTV. Facts + labeled limitations.
 */
import type {
  CapacityResult,
  Concentration,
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
    findings.push({
      id: "capacity.no-route",
      severity: "flag",
      title: "No executable route observed",
      body: "Jupiter returned no viable onchain route from the collateral to the debt asset at any tested size. If this token were accepted as collateral today, liquidation would have no observed execution path.",
      evidence: [
        { label: "tested sizes", provenance: { kind: "user" }, value: capacity.rows.map((r) => formatUsd(r.sizeUsd)).join(", ") },
        { label: "routes requested", provenance: { kind: "jupiter", endpoint: "/swap/v2/build", plan: jupPlan(i), retrievedAt: Date.now() } },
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
          ? "No tested size met the constraint"
          : maxPass >= scenario.exposureUsd
            ? `Observed capacity covers the ${formatUsd(scenario.exposureUsd)} exposure`
            : `Observed capacity ${formatUsd(maxPass)} of ${formatUsd(scenario.exposureUsd)} required`,
      body:
        maxPass === null
          ? `Every quoted size exceeded the ${scenario.impactConstraintPct}% execution-cost constraint.`
          : `Largest tested sale within the ${scenario.impactConstraintPct}% constraint: ${formatUsd(maxPass)}.${
              capacity.boundNote ? ` ${capacity.boundNote}.` : ""
            } Quotes are point-in-time observations, not guarantees.`,
      evidence: [
        { label: "exposure (required sale)", provenance: { kind: "user" }, value: formatUsd(scenario.exposureUsd) },
        { label: "constraint", provenance: { kind: "user" }, value: `≤ ${scenario.impactConstraintPct}% total execution cost` },
        {
          label: "reference",
          provenance: i.prices[0]
            ? { kind: "jupiter", endpoint: "/price/v3", plan: jupPlan(i), retrievedAt: i.prices[0].retrievedAt }
            : { kind: "unavailable", reason: "no reference price" },
          value: shortfallAt(scenario.exposureUsd) ? `shortfall ${formatPct(shortfallAt(scenario.exposureUsd)!.shortfallPct)}` : undefined,
        },
      ],
    });
    if (cliff && cliff.status !== "quoted") {
      findings.push({
        id: "capacity.cliff-failed",
        severity: "caution",
        title: `Quote failed at ${formatUsd(cliff.sizeUsd)}`,
        body: `The first size beyond the observed passing range could not be quoted (${cliff.error ?? "upstream failure"}). Capacity beyond ${formatUsd(maxPass ?? 0)} is unknown.`,
        evidence: [{ label: "quote attempt", provenance: { kind: "jupiter", endpoint: "/swap/v2/build", plan: jupPlan(i), retrievedAt: cliff.quoteAt } }],
      });
    }
    // route composition evidence
    const routeLabels = new Set(quotedRows.flatMap((r) => (r.legs ?? []).map((l) => l.label)));
    const rfqPresent = quotedRows.some((r) => r.engine === "aggregated-rfq" && r.router && r.router !== "metis");
    if (routeLabels.size > 0) {
      findings.push({
        id: "capacity.routes",
        severity: "info",
        title: `Execution spread across ${routeLabels.size} venues`,
        body: `Observed routes used: ${[...routeLabels].join(", ")}.${rfqPresent ? " The aggregated lane may include RFQ market-maker liquidity (router: not metis) — that is inventory, not pool liquidity, and is labeled as such." : ""}`,
        evidence: [{ label: "quote legs", provenance: { kind: "derived", spec: "CALCULATIONS.md §3" } }],
      });
    }
  }
  if (failedRows.length > 0) {
    findings.push({
      id: "capacity.failed-rows",
      severity: "caution",
      title: `${failedRows.length} of ${capacity.rows.length} quote attempts failed upstream`,
      body: "Failed sizes are excluded from the capacity estimate and shown in the ladder. This may indicate rate limiting or upstream instability.",
      evidence: [{ label: "errors", provenance: { kind: "unavailable", reason: "upstream failure" }, value: failedRows.map((r) => `${formatUsd(r.sizeUsd)}: ${r.error ?? "?"}`).join("; ") }],
    });
  }

  // ---- authority findings ------------------------------------------------------
  if (mint.freezeAuthority) {
    findings.push({
      id: "authority.freeze",
      severity: "caution",
      title: "Freeze authority exists",
      body: `The mint has a freeze authority (${mint.freezeAuthority}). A freeze could make tokens untransferable — a direct liquidation blocker. This is an onchain fact, not a judgment; review who controls it before admitting as collateral.`,
      evidence: [{ label: "freeze authority", provenance: mint.provenance, value: mint.freezeAuthority }],
    });
  } else {
    findings.push({
      id: "authority.freeze-none",
      severity: "info",
      title: "No freeze authority",
      body: "The mint account has no freeze authority set — tokens cannot be frozen by an authority.",
      evidence: [{ label: "mint verification", provenance: mint.provenance }],
    });
  }
  if (mint.mintAuthority) {
    findings.push({
      id: "authority.mint",
      severity: "caution",
      title: "Mint authority exists",
      body: `Supply can be expanded by ${mint.mintAuthority}. Future issuance would dilute collateral value and is a standard check in venue admission checklists.`,
      evidence: [{ label: "mint authority", provenance: mint.provenance, value: mint.mintAuthority }],
    });
  }
  if (i.token?.honeypot) {
    findings.push({
      id: "authority.honeypot",
      severity: "flag",
      title: "Flagged as honeypot by CoinGecko",
      body: "CoinGecko's token info marks this asset as a honeypot (sells may be impossible). Verify independently before any collateral use.",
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
      body: `Account-level concentration (top-20 token accounts vs verified supply). Multiple accounts may belong to one entity, and vaults/exchanges are not distinguished — treat as a floor on true concentration, not an accusation.`,
      evidence: [
        { label: "basis", provenance: concentration.provenance, value: concentration.basis },
        ...(concentration.accounts[0]
          ? [{ label: "largest account", provenance: concentration.provenance, value: `${formatPct(concentration.accounts[0].sharePct, 1)}` }]
          : []),
      ],
    });
  } else {
    findings.push({
      id: "concentration.missing",
      severity: "caution",
      title: "Holder concentration unavailable",
      body: "No holder snapshot could be retrieved (CoinGecko Analyst key required, or Helius free key for onchain accounts). Concentration risk cannot be assessed in this report.",
      evidence: [{ label: "source status", provenance: { kind: "unavailable", reason: "no holder source available" } }],
    });
  }

  // ---- market quality ---------------------------------------------------------
  if (market) {
    if (market.totalReserveUsd > 0) {
      findings.push({
        id: "market.reserve-vs-executable",
        severity: "info",
        title: `Reserve liquidity ${formatUsd(market.totalReserveUsd)} across ${market.pools.length} pools`,
        body: "Reserves are pool-side TVL, not executable quotations — the ladder above is the executable measurement. Reserve depth typically overstates what can actually be sold at size.",
        evidence: [
          { label: "pool discovery", provenance: market.pools[0]?.provenance ?? { kind: "unavailable", reason: "no pools" } },
        ],
      });
      if (market.totalReserveUsd < scenario.exposureUsd) {
        findings.push({
          id: "market.reserve-under-exposure",
          severity: "flag",
          title: "Pool reserves are smaller than the exposure",
          body: `Total deduped pool reserves (${formatUsd(market.totalReserveUsd)}) are below the required liquidation size (${formatUsd(scenario.exposureUsd)}). Executable capacity will be lower still.`,
          evidence: [
            { label: "reserves", provenance: { kind: "derived", spec: "CALCULATIONS.md §5 pool-set dedupe" }, value: formatUsd(market.totalReserveUsd) },
            { label: "exposure", provenance: { kind: "user" }, value: formatUsd(scenario.exposureUsd) },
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
        body: `Parkinson estimator over ${market.volatility.windowDays}d of daily OHLCV (${market.volatility.candleCount} candles) from the token's most liquid pool.`,
        evidence: [{ label: "ohlcv", provenance: market.volatility.provenance }],
      });
    } else {
      findings.push({
        id: "market.volatility-missing",
        severity: "caution",
        title: "Insufficient price history for volatility",
        body: "Fewer than 5 usable daily candles were available. Historical behavior cannot be characterized.",
        evidence: [{ label: "ohlcv", provenance: market.volatility.provenance }],
      });
    }
  } else {
    findings.push({
      id: "market.missing",
      severity: "caution",
      title: "Pool discovery unavailable",
      body: "No pool data could be retrieved, so reserve liquidity and pool composition are unknown. Capacity was measured from live quotes only.",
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
      body: "Stablecoins are not assumed to be worth $1. Quoted output values use the sourced reference price at quote time; a peg deviation shifts the effective shortfall.",
      evidence: [
        {
          label: "price source",
          provenance:
            debtPrice.source === "jupiter-price-v3"
              ? ({ kind: "jupiter", endpoint: "/price/v3", plan: debtPrice.plan ?? "keyless", retrievedAt: debtPrice.retrievedAt } as Provenance)
              : ({ kind: "coingecko", endpoint: "/onchain/.../tokens/{mint}", plan: "analyst", retrievedAt: debtPrice.retrievedAt } as Provenance),
          value: `$${debtPrice.usdPrice}`,
        },
      ],
    });
  }

  return { findings, verdict };
}
