import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Fixture-based adapter tests: fetch is stubbed with recorded provider
 * responses (from scripts/poc + live captures). No network in unit mode.
 */

const rpcOk = (result: unknown) => ({ jsonrpc: "2.0", id: 1, result });

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (url: string, init: RequestInit = {} as RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", mock);
  return mock;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("solana adapter (fixtures)", () => {
  it("verifies a mint from parsed account info", async () => {
    stubFetch(() =>
      json(
        rpcOk({
          value: {
            owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
            data: {
              parsed: {
                type: "mint",
                info: {
                  decimals: 6,
                  supply: "8080317045546044",
                  mintAuthority: "BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG",
                  freezeAuthority: "7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar",
                  isInitialized: true,
                },
              },
            },
          },
        }),
      ),
    );
    const { verifyMint } = await import("./solana");
    const m = await verifyMint("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(m).toMatchObject({
      exists: true,
      decimals: 6,
      program: "spl-token",
      mintAuthority: "BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG",
      freezeAuthority: "7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar",
      supplyRaw: "8080317045546044",
    });
    expect(m!.provenance.kind).toBe("onchain");
  });

  it("returns null for a nonexistent account", async () => {
    stubFetch(() => json(rpcOk({ value: null })));
    const { verifyMint } = await import("./solana");
    expect(await verifyMint("4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4")).toBeNull();
  });

  it("retries 429 then succeeds (public RPC behavior)", async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      if (calls === 1) return json({ jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too many requests" } });
      return json(rpcOk({ value: null }));
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { verifyMint } = await import("./solana");
    const result = await verifyMint("4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4");
    vi.useRealTimers();
    expect(result).toBeNull();
    expect(calls).toBe(2);
  });

  it("rejects malformed RPC payloads instead of coercing", async () => {
    stubFetch(() => json(rpcOk({ value: { owner: "x", data: { parsed: { type: "mint", info: { decimals: "six" } } } } })));
    const { verifyMint } = await import("./solana");
    await expect(verifyMint("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).rejects.toThrow(/schema mismatch/i);
  });
});
