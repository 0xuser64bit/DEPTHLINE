import { describe, expect, it } from "vitest";
import { SolanaAddress } from "./schemas";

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
