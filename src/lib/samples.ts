/**
 * Curated preflight samples — three liquidity regimes, chosen so a first-time
 * visitor can see the whole decision surface quickly: a deep multi-venue book,
 * a mid-tier single-venue skew, and a long-tail thin book that breaks early.
 */
export const SAMPLES = [
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", note: "deep, multi-venue" },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", note: "mid-tier, single-venue skew" },
  { mint: "74SBV4zDXxTRgv1pEMoECskKBkZHc2yGPnc7GYVepump", symbol: "swarms", note: "long-tail, thin book" },
] as const;
