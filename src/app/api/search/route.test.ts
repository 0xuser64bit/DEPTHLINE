import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ searchTokens: vi.fn() }));

vi.mock("@/lib/providers/jupiter", () => ({
  searchTokens: mocks.searchTokens,
}));

import { GET } from "./route";

const BONK = {
  address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  symbol: "Bonk",
  name: "Bonk",
  usdPrice: 0.0000017,
};

function ask(q?: string) {
  const url = `http://test/api/search${q === undefined ? "" : `?q=${encodeURIComponent(q)}`}`;
  return GET(new NextRequest(url, { headers: { "x-real-ip": `t-${Math.random()}` } }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/search", () => {
  it("returns canonical token matches for a name or symbol", async () => {
    mocks.searchTokens.mockResolvedValue([BONK]);
    const res = await ask("  bonk  ");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { tokens: [BONK] } });
    expect(mocks.searchTokens).toHaveBeenCalledWith("bonk");
  });

  it("rejects a missing, blank or overlong query", async () => {
    for (const q of [undefined, "   ", "x".repeat(65)]) {
      const res = await ask(q);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("invalid_query");
    }
    expect(mocks.searchTokens).not.toHaveBeenCalled();
  });

  it("fails softly when the upstream search is down", async () => {
    mocks.searchTokens.mockRejectedValue(new Error("jupiter down"));
    const res = await ask("bonk");
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("search_unavailable");
  });
});
