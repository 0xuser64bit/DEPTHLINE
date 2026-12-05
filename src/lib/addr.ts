/**
 * Address validation — canonical base58 decode/encode check via @scure/base.
 * A user string is trusted only after byte-level round-trip validation.
 */
import { base58 } from "@scure/base";

export function isValidSolanaAddress(s: string): boolean {
  if (s.length < 32 || s.length > 44) return false;
  if (!/^[1-9A-HJ-NP-Za-km-z]+$/.test(s)) return false;
  try {
    const bytes = base58.decode(s);
    if (bytes.length !== 32) return false;
    return base58.encode(bytes) === s;
  } catch {
    return false;
  }
}

/** Well-known program ids (facts used for labeling, not security decisions). */
/** SPL Token program (verified on-chain, Dec 2026). */
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const NATIVE_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

export function tokenProgramName(programId: string): string {
  if (programId === TOKEN_PROGRAM) return "spl-token";
  if (programId === TOKEN_2022_PROGRAM) return "token-2022";
  return programId;
}

/**
 * Quote context only: Jupiter /build requires a taker pubkey; nothing is ever
 * signed or sent. Using a fixed public key keeps requests deterministic.
 */
export const QUOTE_TAKER = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
