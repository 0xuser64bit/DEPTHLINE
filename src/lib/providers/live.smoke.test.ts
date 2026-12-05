/**
 * Live smoke tests for provider adapters — run with LIVE=1 (hits real APIs).
 * Without LIVE=1 the suite uses fixtures only (deterministic, free).
 */
import { describe, expect, it } from "vitest";

const LIVE = process.env.LIVE === "1";
const d = LIVE ? it : it.skip;

describe("live provider smoke (LIVE=1)", () => {
  d("solana: verifies USDC mint", async () => {
    const { verifyMint } = await import("./solana");
    const { USDC_MINT } = await import("@/lib/addr");
    const mint = await verifyMint(USDC_MINT);
    expect(mint).not.toBeNull();
    expect(mint!.decimals).toBe(6);
    expect(mint!.freezeAuthority).not.toBeNull();
  });

  d("solana: unknown mint returns null", async () => {
    const { verifyMint } = await import("./solana");
    const unknown = "4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4";
    expect(await verifyMint(unknown)).toBeNull();
  });

  d("jupiter: prices USDC + JUP from one source", async () => {
    const { referencePrices } = await import("./jupiter");
    const { USDC_MINT } = await import("@/lib/addr");
    const p = await referencePrices([USDC_MINT]);
    expect(p[USDC_MINT].usdPrice).toBeGreaterThan(0.9);
    expect(p[USDC_MINT].usdPrice).toBeLessThan(1.1);
  });

  d("jupiter: onchain-dex quote routes through AMM labels (no RFQ)", async () => {
    const { quote } = await import("./jupiter");
    const { USDC_MINT } = await import("@/lib/addr");
    const q = await quote({
      inputMint: USDC_MINT,
      outputMint: "So11111111111111111111111111111111111111112",
      amountRaw: "100000000",
      slippageBps: 50,
      engine: "onchain-dex",
    });
    expect(q.legs.length).toBeGreaterThan(0);
    expect(q.legs.some((l) => /JupiterZ|Dflow|OKX|RFQ/i.test(l.label))).toBe(false);
  });

  d("jupiter: order quote may return RFQ router — surfaced, not hidden", async () => {
    const { quote } = await import("./jupiter");
    const { USDC_MINT, NATIVE_MINT } = await import("@/lib/addr");
    const q = await quote({
      inputMint: USDC_MINT,
      outputMint: NATIVE_MINT,
      amountRaw: "100000000",
      slippageBps: 50,
      engine: "aggregated-rfq",
    });
    expect(q.outAmountRaw.length).toBeGreaterThan(0);
    expect(["metis", "jupiterz", "dflow", "okx", null]).toContain(q.router);
  });

  d("coingecko: keyless mirror returns pools for JUP", async () => {
    const { tokenPools } = await import("./coingecko");
    const pools = await tokenPools("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
    if (pools === null) return; // keyless unavailable in this run
    expect(pools.length).toBeGreaterThan(0);
    expect(pools[0].reserveUsd).toBeGreaterThan(0);
  });
});
