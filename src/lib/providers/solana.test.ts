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

  // Recorded shapes (publicnode, Dec 2026): a wallet's data is raw base64,
  // a program parses as "program", a token account as "account". Each is
  // an answer ("not a mint"), not an upstream failure.
  it.each([
    [
      "a wallet",
      { owner: "11111111111111111111111111111111", executable: false, data: ["", "base64"] },
      { kind: "wallet" },
    ],
    [
      "a program",
      {
        owner: "BPFLoaderUpgradeab1e11111111111111111111111",
        executable: true,
        data: { parsed: { info: { programData: "3gvYRKWyXRR9xKWe1ZjPhLY5ZJRN7KDB4rFZFGoJfFk2" }, type: "program" }, program: "bpf-upgradeable-loader" },
      },
      { kind: "program" },
    ],
    [
      "a token account",
      {
        owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
        executable: false,
        data: {
          parsed: {
            type: "account",
            info: { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", owner: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", state: "initialized" },
          },
          program: "spl-token",
        },
      },
      { kind: "token-account", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
    ],
  ])("tells %s apart from a mint", async (_name, value, expected) => {
    stubFetch(() => json(rpcOk({ value })));
    const { inspectAccount, verifyMint } = await import("./solana");
    expect(await inspectAccount("4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4")).toEqual(expected);
    expect(await verifyMint("4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4")).toBeNull();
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

  it("retries a transient network error then succeeds", async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      if (calls === 1) throw new TypeError("fetch failed");
      return json(rpcOk({ value: null }));
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { verifyMint } = await import("./solana");
    const result = await verifyMint("4Nd1mBQtrMJVYVfKf2PJy9NZ8Z1AtmR7unpCq8ig6qf4");
    vi.useRealTimers();
    expect(result).toBeNull();
    expect(calls).toBe(2);
  });

  it("does not retry non-retriable JSON-RPC errors (invalid params)", async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return json({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "Invalid params" } });
    });
    const { verifyMint } = await import("./solana");
    await expect(verifyMint("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).rejects.toThrow(/Invalid params/);
    expect(calls).toBe(1);
  });

  it("caches mint verification across calls (no repeat RPC)", async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return json(rpcOk({ value: null }));
    });
    const { verifyMint } = await import("./solana");
    const addr = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    expect(await verifyMint(addr)).toBeNull();
    expect(await verifyMint(addr)).toBeNull();
    expect(calls).toBe(1);
  });

  it("topTokenAccounts makes no RPC call without a keyed RPC (public RPCs refuse it)", async () => {
    vi.stubEnv("HELIUS_API_KEY", "");
    vi.stubEnv("SOLANA_RPC_URL", "");
    const fetchMock = stubFetch(() => json(rpcOk({ value: [] })));
    const { topTokenAccounts, holderSnapshotSupported } = await import("./solana");
    expect(holderSnapshotSupported()).toBe(false);
    expect(await topTokenAccounts("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("topTokenAccounts fetches largest+supply and computes bigint shares", async () => {
    vi.stubEnv("HELIUS_API_KEY", "test-key");
    const methods: string[] = [];
    stubFetch((_url, init) => {
      const body = JSON.parse(String(init.body)) as { method: string };
      methods.push(body.method);
      if (body.method === "getTokenLargestAccounts") {
        return json(
          rpcOk({
            value: [
              { address: "A1", amount: "250000", decimals: 6 },
              { address: "A2", amount: "0", decimals: 6 },
              { address: "A3", amount: "notanumber", decimals: 6 },
            ],
          }),
        );
      }
      return json(rpcOk({ value: { amount: "1000000", decimals: 6 } }));
    });
    const { topTokenAccounts } = await import("./solana");
    const holders = await topTokenAccounts("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(holders?.accounts).toEqual([{ address: "A1", rawAmount: "250000", sharePct: 25 }]);
    expect(holders?.retrievedAt).toBeTypeOf("number");
    expect(methods.sort()).toEqual(["getTokenLargestAccounts", "getTokenSupply"]);
    // second call served from cache — no new RPC
    const before = methods.length;
    expect(await topTokenAccounts("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).toEqual(holders);
    expect(methods.length).toBe(before);
    vi.unstubAllEnvs();
  });

  it("retries a transient holder snapshot failure once on a keyed RPC", async () => {
    vi.stubEnv("HELIUS_API_KEY", "test-key");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let largestCalls = 0;
    let supplyCalls = 0;
    stubFetch((_url, init) => {
      const body = JSON.parse(String(init.body)) as { method: string };
      if (body.method === "getTokenLargestAccounts") {
        largestCalls += 1;
        if (largestCalls === 1) {
          return json({ jsonrpc: "2.0", id: 1, error: { code: -32603, message: "Internal error" } });
        }
        return json(rpcOk({ value: [{ address: "A1", amount: "250000", decimals: 6 }] }));
      }
      supplyCalls += 1;
      return json(rpcOk({ value: { amount: "1000000", decimals: 6 } }));
    });
    const { topTokenAccounts } = await import("./solana");
    const holders = await topTokenAccounts("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    vi.useRealTimers();
    expect(holders?.accounts).toEqual([{ address: "A1", rawAmount: "250000", sharePct: 25 }]);
    expect(largestCalls).toBe(2);
    expect(supplyCalls).toBe(1);
    vi.unstubAllEnvs();
  });

  it("rejects malformed RPC payloads instead of coercing", async () => {
    stubFetch(() => json(rpcOk({ value: { owner: "x", data: { parsed: { type: "mint", info: { decimals: "six" } } } } })));
    const { verifyMint } = await import("./solana");
    await expect(verifyMint("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")).rejects.toThrow(/schema mismatch/i);
  });
});
