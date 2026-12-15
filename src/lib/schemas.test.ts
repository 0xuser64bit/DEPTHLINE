import { describe, expect, it } from "vitest";
import { ScenarioSchema, SolanaAddress } from "./schemas";

describe("SolanaAddress", () => {
  it("accepts a canonical 32-byte base58 pubkey", () => {
    expect(SolanaAddress.safeParse("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN").success).toBe(true);
  });

  it("rejects base58 strings that do not decode to exactly 32 bytes", () => {
    // 44 leading '1's are valid base58 characters and within the length range,
    // but decode to 44 zero bytes rather than an Ed25519 pubkey.
    expect(SolanaAddress.safeParse("1".repeat(44)).success).toBe(false);
    expect(SolanaAddress.safeParse("z".repeat(44)).success).toBe(false);
  });
});

describe("ScenarioSchema", () => {
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const scenario = {
    collateralMint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    debtMint: USDC,
    exposureUsd: 50_000,
    impactConstraintPct: 5,
    ladderUsd: [1000, 5000],
    slippageBps: 50,
    engines: ["onchain-dex"],
  };

  it("accepts a sale of one token into another", () => {
    expect(ScenarioSchema.safeParse(scenario).success).toBe(true);
  });

  it("rejects selling a token into itself", () => {
    const r = ScenarioSchema.safeParse({ ...scenario, collateralMint: USDC });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["debtMint"]);
  });

  it("normalizes ladder order and lane order, dropping repeats", () => {
    const r = ScenarioSchema.parse({
      ...scenario,
      ladderUsd: [5000, 1000, 5000, 500],
      engines: ["aggregated-rfq", "onchain-dex"],
    });
    expect(r.ladderUsd).toEqual([500, 1000, 5000]);
    expect(r.engines).toEqual(["onchain-dex", "aggregated-rfq"]);
    const dup = ScenarioSchema.parse({ ...scenario, engines: ["onchain-dex", "onchain-dex"] });
    expect(dup.engines).toEqual(["onchain-dex"]);
  });
});
