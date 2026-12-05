/**
 * Solana onchain adapter — read-only JSON-RPC.
 * Path: Helius RPC (when HELIUS_API_KEY set) → public RPC fallback.
 * Uses plain fetch (no web3 SDK): our read needs are 3 methods and the
 * Worker-deployable bundle stays small.
 *
 * Public RPC rate-limits hard (observed 429s on getTokenLargestAccounts);
 * the gate serializes + spaces calls, and retries back off exponentially.
 */
import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { tokenProgramName } from "@/lib/addr";
import type { HolderAccount, MintVerification, Provenance } from "@/lib/types";
import { LargestAccounts, MintAccountInfo, RpcResponse } from "@/lib/schemas";
import { Gate } from "./gate";
import { ProviderError } from "./http";

const rpcGate = new Gate(env.heliusKey ? 120 : 2200);

function rpcUrl(): string {
  if (env.solanaRpcUrl) return env.solanaRpcUrl;
  if (env.heliusKey) return `https://mainnet.helius-rpc.com/?api-key=${env.heliusKey}`;
  return env.publicRpcUrl;
}

/** If the primary keyless endpoint 403s (egress blocks), fail over once. */
function fallbackRpcUrl(): string | null {
  if (env.solanaRpcUrl || env.heliusKey) return null;
  return env.publicRpcUrlFallback;
}

export function rpcProvenance(): Provenance {
  return {
    kind: "onchain",
    source: env.heliusKey ? "helius" : "public-rpc",
    retrievedAt: Date.now(),
  };
}

async function postRpc<T extends z.ZodTypeAny>(
  url: string,
  method: string,
  params: unknown[],
  schema: T,
): Promise<z.output<T>> {
  const label = `rpc:${method}`;
  for (let attempt = 0; ; attempt++) {
    const raw = await fetch(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(20_000),
      },
    ).catch((err) => {
      throw new ProviderError(`${label} → network failure`, undefined, String(err));
    });

    const json = await raw.json().catch(() => null);
    const parsed = RpcResponse.safeParse(json);
    if (!parsed.success) {
      throw new ProviderError(`${label} → malformed response`, raw.status);
    }
    if (parsed.data.error) {
      const code = parsed.data.error.code;
      const retriable = code === 429 || code === -32005 || code >= -32600;
      if (retriable && attempt < 3) {
        const delay = Math.min(30_000, 1500 * 2 ** attempt) + Math.random() * 400;
        log.warn("rpc retry", { method, code, delay });
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      throw new ProviderError(`${label} → ${parsed.data.error.message}`, undefined, parsed.data.error);
    }
    const out = schema.safeParse(parsed.data.result);
    if (!out.success) {
      throw new ProviderError(`${label} → response schema mismatch`, undefined, out.error.issues);
    }
    log.provider("solana", method, 0);
    return out.data;
  }
}

async function rpcCall<T extends z.ZodTypeAny>(method: string, params: unknown[], schema: T): Promise<z.output<T>> {
  return rpcGate.run(async () => {
    try {
      return await postRpc(rpcUrl(), method, params, schema);
    } catch (err) {
      // keyless egress failover (public RPC endpoints block cloud/worker IPs)
      const fb = fallbackRpcUrl();
      if (fb && err instanceof ProviderError && (err.status === 403 || /blocked/i.test(err.message))) {
        log.warn("rpc failover", { method, to: "official public rpc" });
        return postRpc(fb, method, params, schema);
      }
      throw err;
    }
  });
}

/** Verify a mint account; returns null when the account does not exist. */
export async function verifyMint(address: string): Promise<MintVerification | null> {
  const result = await rpcCall("getAccountInfo", [address, { encoding: "jsonParsed" }], MintAccountInfo);
  const value = result.value;
  if (!value) return null;
  const info = value.data.parsed.info;
  if (!info || value.data.parsed.type !== "mint") {
    return null;
  }
  return {
    address,
    exists: true,
    program: tokenProgramName(value.owner),
    decimals: info.decimals,
    supplyRaw: info.supply,
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    isInitialized: info.isInitialized,
    provenance: rpcProvenance(),
  };
}

/**
 * Top-20 token accounts (NOT beneficial owners — labeled as such everywhere).
 * Returns null when upstream is unavailable; callers degrade honestly.
 */
export async function topTokenAccounts(mint: string): Promise<HolderAccount[] | null> {
  const result = await rpcCall("getTokenLargestAccounts", [mint], LargestAccounts);
  const value = result.value;
  if (!value) return null;
  const total = await rpcCall("getTokenSupply", [mint], z.object({ value: z.object({ amount: z.string(), decimals: z.number() }) }));
  const supply = BigInt(total.value.amount);
  return value
    .map((a) => ({
      address: a.address,
      rawAmount: a.amount,
      sharePct: supply > 0n ? Number(BigInt(a.amount) * 10_000n / supply) / 100 : 0,
    }))
    .filter((a) => BigInt(a.rawAmount) > 0n);
}
