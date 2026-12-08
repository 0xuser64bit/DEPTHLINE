import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const COLL = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const DEBT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const mocks = vi.hoisted(() => ({
  verifyMint: vi.fn(),
  referencePrices: vi.fn(),
  quote: vi.fn(),
}));

vi.mock("@/lib/providers/solana", () => ({
  verifyMint: mocks.verifyMint,
}));

vi.mock("@/lib/providers/jupiter", () => ({
  referencePrices: mocks.referencePrices,
  quote: mocks.quote,
  NoRouteError: class NoRouteError extends Error {},
}));

import { POST } from "./route";

function mintInfo(address: string, decimals: number) {
  return {
    address,
    exists: true,
    program: "spl-token",
    decimals,
    supplyRaw: "1000000",
    mintAuthority: null,
    freezeAuthority: null,
    isInitialized: true,
    provenance: { kind: "onchain", source: "public-rpc", retrievedAt: 1 },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyMint.mockImplementation(async (addr: string) =>
    addr === COLL ? mintInfo(COLL, 0) : mintInfo(DEBT, 6),
  );
  mocks.referencePrices.mockResolvedValue({
    [COLL]: { usdPrice: 200_000 },
    [DEBT]: { usdPrice: 1 },
  });
  mocks.quote.mockResolvedValue({
    inAmountRaw: "0",
    outAmountRaw: "1000000",
    otherAmountThresholdRaw: "995000",
    priceImpactPct: 0,
    legs: [],
    router: null,
    engine: "onchain-dex",
    quoteAt: 1,
    slippageBps: 50,
  });
});

describe("POST /api/quote", () => {
  it("records a failed row instead of quoting a zero raw amount", async () => {
    const req = new NextRequest("http://test/api/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        collateralMint: COLL,
        debtMint: DEBT,
        sizeUsd: 1,
        slippageBps: 50,
        engine: "onchain-dex",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(mocks.quote).not.toHaveBeenCalled();
    expect(json.data.row.status).toBe("failed");
    expect(json.data.row.inputRaw).toBe("0");
    expect(json.data.row.error).toContain("rounds below one raw token unit");
  });

  it("rejects non-JSON mutations and oversized bodies at the guard", async () => {
    const plain = new NextRequest("http://test/api/quote", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });
    expect((await POST(plain)).status).toBe(415);

    const huge = new NextRequest("http://test/api/quote", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "9999999" },
      body: "{}",
    });
    expect((await POST(huge)).status).toBe(413);
    expect(mocks.quote).not.toHaveBeenCalled();
  });

  it("records a failed row instead of a 502 when USD→raw overflows", async () => {
    mocks.referencePrices.mockResolvedValue({ [COLL]: { usdPrice: 1e-10 }, [DEBT]: { usdPrice: 1 } });
    const req = new NextRequest("http://test/api/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        collateralMint: COLL,
        debtMint: DEBT,
        sizeUsd: 1_000_000,
        slippageBps: 50,
        engine: "onchain-dex",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(mocks.quote).not.toHaveBeenCalled();
    expect(json.data.row.status).toBe("failed");
    expect(json.data.row.error).toContain("unsupported number");
  });
});
