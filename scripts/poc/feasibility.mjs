#!/usr/bin/env node
/**
 * DEPTHLINE Stage 1 — Data feasibility proof of concept.
 *
 * Runs the full analysis pipeline against three real Solana assets
 * (high / mid / long-tail liquidity) using only free, unauthenticated access:
 *
 *   1. Mint verification   — public Solana RPC `getAccountInfo` (jsonParsed)
 *   2. Token market data   — Jupiter Token API v2 (fallback for CoinGecko Onchain,
 *                            which requires the hackathon Analyst key)
 *   3. Reference pricing   — Jupiter Price API v3 (never assumes stable = $1)
 *   4. Quote ladder        — Jupiter Swap API v2 `/swap/v2/build`
 *                            (Metis onchain routing only; no transactions sent)
 *   5. Holder snapshot     — public RPC `getTokenLargestAccounts` (rate-limited,
 *                            Helius is the production path)
 *
 * Outputs a JSON report per asset. This script is evidence for Stage 1 sign-off:
 * every number printed is derived from a live provider response.
 *
 * Usage: node scripts/poc/feasibility.mjs [asset-preset]
 * Presets: liquid | mid | longtail | all
 */

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const JUP = process.env.JUPITER_BASE_URL ?? "https://api.jup.ag";
const DEBT_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"; // USDC (output asset)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function jfetch(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (res.status === 429) {
      const wait = 1000 * 2 ** i;
      console.warn(`  429 on ${url.split("?")[0]} — backing off ${wait}ms`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url.split("?")[0]}`);
    return res.json();
  }
  throw new Error(`rate-limited after ${tries} attempts: ${url.split("?")[0]}`);
}

async function rpc(method, params) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  for (let i = 0; i < 4; i++) {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    const json = await res.json();
    if (json.error?.code === 429) {
      const wait = 1500 * 2 ** i;
      console.warn(`  RPC 429 on ${method} — backing off ${wait}ms`);
      await sleep(wait);
      continue;
    }
    if (json.error) throw new Error(`RPC ${method}: ${JSON.stringify(json.error)}`);
    return json.result;
  }
  throw new Error(`RPC rate-limited: ${method}`);
}

/** Step 1 — verify the mint account exists and extract token facts. */
async function verifyMint(mint) {
  const info = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  if (!info?.value) throw new Error(`mint not found on chain: ${mint}`);
  const parsed = info.value.data?.parsed?.info;
  if (!parsed) throw new Error(`account ${mint} is not a SPL/Token-2022 mint`);
  return {
    ownerProgram: info.value.owner,
    decimals: parsed.decimals,
    supplyRaw: parsed.supply,
    mintAuthority: parsed.mintAuthority ?? null,
    freezeAuthority: parsed.freezeAuthority ?? null,
    isInitialized: parsed.isInitialized,
  };
}

/** Step 2 — Jupiter Token API v2: market metadata + organic score. */
async function tokenInfo(mint) {
  const rows = await jfetch(`${JUP}/tokens/v2/search?query=${mint}`);
  const row = rows.find((t) => t.id === mint);
  if (!row) return null;
  return {
    symbol: row.symbol,
    name: row.name,
    decimals: row.decimals,
    liquidityUsd: row.liquidity,
    organicScore: row.organicScore,
    organicScoreLabel: row.organicScoreLabel,
    totalSupply: row.totalSupply,
    isVerified: row.isVerified ?? null,
    topHolders: row.topHolders ?? null,
  };
}

/** Step 3 — Price v3: sourced reference prices (USDC included). */
async function referencePrices(mints) {
  const data = await jfetch(`${JUP}/price/v3?ids=${mints.join(",")}`);
  const out = {};
  for (const [mint, v] of Object.entries(data)) out[mint] = { usdPrice: v.usdPrice, blockId: v.blockId };
  return out;
}

/** Step 4 — quote ladder via /swap/v2/build (Metis onchain routing). */
async function quote(inputMint, outputMint, amountRaw, taker) {
  const url =
    `${JUP}/swap/v2/build?inputMint=${inputMint}&outputMint=${outputMint}` +
    `&amount=${amountRaw}&taker=${taker}&slippageBps=50`;
  const d = await jfetch(url);
  if (d.error) throw new Error(`quote rejected: ${JSON.stringify(d.error)}`);
  return {
    outAmountRaw: d.outAmount,
    priceImpactPct: d.priceImpactPct,
    otherAmountThresholdRaw: d.otherAmountThreshold,
    legs: (d.routePlan ?? []).map((s) => ({ label: s.swapInfo.label, percent: s.percent })),
    nLegs: (d.routePlan ?? []).length,
  };
}

const USD_LADDER = [100, 500, 1_000, 5_000, 10_000, 25_000, 50_000];

async function analyzeAsset(label, mint) {
  console.log(`\n=== ${label} — ${mint} ===`);
  const report = { label, mint, errors: [] };

  // 1. Onchain mint verification
  try {
    report.mint = await verifyMint(mint);
    console.log(`  mint: decimals=${report.mint.decimals} supply=${BigInt(report.mint.supplyRaw)} freeze=${report.mint.freezeAuthority ? "present" : "none"} mintAuth=${report.mint.mintAuthority ? "present" : "none"}`);
  } catch (e) {
    report.errors.push(`mint: ${e.message}`);
    console.log(`  mint FAILED: ${e.message}`);
    return report;
  }

  // 2. Market metadata (Jupiter as CoinGecko-Onchain fallback)
  try {
    report.token = await tokenInfo(mint);
    console.log(`  token: ${report.token?.symbol} liq=$${Math.round(report.token?.liquidityUsd ?? 0)} organic=${report.token?.organicScoreLabel}`);
  } catch (e) {
    report.errors.push(`tokenInfo: ${e.message}`);
  }

  // 3. Reference prices — price the collateral AND the debt asset from the same source
  try {
    report.prices = await referencePrices([mint, DEBT_MINT]);
    const p = report.prices[mint]?.usdPrice;
    const usdc = report.prices[DEBT_MINT]?.usdPrice;
    console.log(`  prices: ${report.token?.symbol}=$${p?.toFixed(6)} USDC=$${usdc?.toFixed(6)}`);
  } catch (e) {
    report.errors.push(`prices: ${e.message}`);
  }

  // 4. Quote ladder — USD sizes → raw amounts → onchain quotes
  const dec = report.mint.decimals;
  const price = report.prices?.[mint]?.usdPrice;
  const usdcPrice = report.prices?.[DEBT_MINT]?.usdPrice;
  const taker = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"; // quote context only, never signs
  report.ladder = [];
  if (price && usdcPrice) {
    for (const usd of USD_LADDER) {
      const human = usd / price;
      const raw = BigInt(Math.round(human * 10 ** dec));
      try {
        const q = await quote(mint, DEBT_MINT, raw, taker);
        const inUsd = Number(raw) / 10 ** dec * price;
        const outUsd = Number(q.outAmountRaw) / 1e6 * usdcPrice;
        const shortfallPct = ((inUsd - outUsd) / inUsd) * 100;
        const entry = {
          usdTarget: usd,
          rawInput: raw.toString(),
          inUsd: +inUsd.toFixed(2),
          outUsd: +outUsd.toFixed(2),
          shortfallPct: +shortfallPct.toFixed(3),
          apiPriceImpactPct: q.priceImpactPct == null ? null : +(+q.priceImpactPct * 100).toFixed(3),
          nLegs: q.nLegs,
          routes: [...new Set(q.legs.map((l) => l.label))],
        };
        report.ladder.push(entry);
        console.log(
          `  ladder $${usd.toLocaleString()}: out=$${outUsd.toFixed(2)} shortfall=${entry.shortfallPct}% legs=${q.nLegs} [${entry.routes.join(",")}]`
        );
      } catch (e) {
        report.ladder.push({ usdTarget: usd, error: e.message });
        console.log(`  ladder $${usd.toLocaleString()}: FAILED — ${e.message}`);
      }
      await sleep(2100); // keyless limit ≈ 0.5 rps
    }
  } else {
    report.errors.push("ladder skipped: missing reference prices");
  }

  // 5. Holder concentration snapshot (public RPC; Helius is production path)
  try {
    const largest = await rpc("getTokenLargestAccounts", [mint]);
    const total = Number(BigInt(report.mint.supplyRaw));
    const accts = largest.value.map((a) => ({
      address: a.address,
      uiAmountString: a.uiAmountString,
      sharePct: +((Number(BigInt(a.amount)) / total) * 100).toFixed(2),
    }));
    report.topHolders = accts.slice(0, 5);
    console.log(`  holders(top5 by share): ${accts.slice(0, 5).map((a) => `${a.sharePct}%`).join(" / ")}`);
  } catch (e) {
    report.errors.push(`holders: ${e.message}`);
  }

  return report;
}

const PRESETS = {
  liquid: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP — deep, multi-DEX
  mid: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", // WIF — mid liquidity
  longtail: "74SBV4zDXxTRgv1pEMoECskKBkZHc2yGPnc7GYVepump", // swarms — thin liquidity
};

const arg = process.argv[2] ?? "all";
const outDir = new URL(".", import.meta.url).pathname;
const run = async () => {
  const results = {};
  for (const [label, mint] of Object.entries(PRESETS)) {
    if (arg !== "all" && arg !== label) continue;
    results[label] = await analyzeAsset(label, mint);
  }
  const path = `${outDir}feasibility-report.json`;
  await (await import("node:fs/promises")).writeFile(path, JSON.stringify(results, null, 2));
  console.log(`\nreport written → ${path}`);
};
run();
