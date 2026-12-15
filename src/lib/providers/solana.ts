/**
 * Solana onchain adapter — read-only JSON-RPC.
 * Path: Helius RPC (when HELIUS_API_KEY set) → public RPC fallback.
 * Uses plain fetch (no web3 SDK): our read needs are 3 methods and the
 * Worker-deployable bundle stays small.
 *
 * Public RPC rate-limits hard (observed 429s on getTokenLargestAccounts);
 * the gate spaces call starts, retries back off exponentially, and mint
 * verifications are cached (60s) so repeat page loads / ladder runs /
 * report assemblies don't re-verify the same mint through the gate.
 */
import { z } from "zod";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { tokenProgramName } from "@/lib/addr";
import type { HolderAccount, MintVerification, Provenance } from "@/lib/types";
import { AccountInfo, LargestAccounts, ParsedMintData, ParsedTokenAccountData, RpcResponse } from "@/lib/schemas";
import { cacheGetWithMeta, cacheSet, cached } from "@/lib/cache";
import { Gate } from "./gate";
import { ProviderError } from "./http";

const rpcGate = new Gate(env.heliusKey ? 120 : 2200);

const TokenSupply = z.object({ value: z.object({ amount: z.string(), decimals: z.number() }) });

function rpcUrl(): string {
  if (env.solanaRpcUrl) return env.solanaRpcUrl;
  if (env.heliusKey) return `https://mainnet.helius-rpc.com/?api-key=${env.heliusKey}`;
  return env.publicRpcUrl;
}

/**
 * Public RPCs refuse getTokenLargestAccounts outright (verified Dec 2026:
 * publicnode answers "Request blocked" / "Indexed requests require a personal
 * token", api.mainnet-beta answers 429 on every call), so a keyless holder
 * snapshot can never succeed — attempting it only spent two paced RPC slots
 * that the mint verification behind them then waited out.
 */
export function holderSnapshotSupported(): boolean {
  return Boolean(env.solanaRpcUrl || env.heliusKey);
}

/** If the primary keyless endpoint 403s (egress blocks), fail over once. */
function fallbackRpcUrl(): string | null {
  if (env.solanaRpcUrl || env.heliusKey) return null;
  return env.publicRpcUrlFallback;
}

export function rpcProvenance(retrievedAt: number = Date.now()): Provenance {
  return {
    kind: "onchain",
    source: env.heliusKey ? "helius" : "public-rpc",
    retrievedAt,
  };
}

/**
 * Retriable JSON-RPC errors: HTTP-style 429, Solana node-behind (-32005),
 * the -32099..-32000 server-error range, and -32603 internal. Client errors
 * (-32600/-32601/-32602/-32700) never fix themselves — retrying them (as a
 * loose `code >= -32600` check did) just burns the gate budget.
 */
function isRetriableRpcCode(code: number): boolean {
  return code === 429 || code === -32603 || (code <= -32000 && code >= -32099);
}

interface RpcOpts {
  /** retries after the first attempt (default 2) */
  retries?: number;
}

async function postRpc<T extends z.ZodTypeAny>(
  url: string,
  method: string,
  params: unknown[],
  schema: T,
  opts: RpcOpts = {},
): Promise<z.output<T>> {
  const label = `rpc:${method}`;
  const maxRetries = opts.retries ?? 2;
  const startedAt = Date.now();
  for (let attempt = 0; ; attempt++) {
    let raw: Response;
    try {
      raw = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      // A transient network error or timeout deserves the same bounded retry
      // as an upstream 429; previously it failed the read immediately.
      if (attempt < maxRetries) {
        const delay = Math.min(30_000, 1200 * 2 ** attempt) + Math.random() * 400;
        log.warn("rpc retry", { method, error: String(err), delay });
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      throw new ProviderError(`${label} → network failure`, undefined, String(err));
    }

    const json = await raw.json().catch(() => null);
    const parsed = RpcResponse.safeParse(json);
    if (!parsed.success) {
      // Non-JSON response (e.g. plain-text 403 egress block, or HTTP 429 page)
      if (raw.status === 429 && attempt < maxRetries) {
        const delay = Math.min(30_000, 1200 * 2 ** attempt) + Math.random() * 400;
        log.warn("rpc retry", { method, status: 429, delay });
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      throw new ProviderError(`${label} → malformed response`, raw.status);
    }
    if (parsed.data.error) {
      const code = parsed.data.error.code;
      if (isRetriableRpcCode(code) && attempt < maxRetries) {
        const delay = Math.min(30_000, 1200 * 2 ** attempt) + Math.random() * 400;
        log.warn("rpc retry", { method, code, delay });
        await new Promise((r) => setTimeout(r, delay));
        continue;
      }
      // Propagate HTTP status so the 403 failover below can see egress blocks
      // even when they arrive as well-formed JSON-RPC errors.
      throw new ProviderError(
        `${label} → ${parsed.data.error.message}`,
        raw.status >= 400 ? raw.status : undefined,
        parsed.data.error,
      );
    }
    const out = schema.safeParse(parsed.data.result);
    if (!out.success) {
      throw new ProviderError(`${label} → response schema mismatch`, undefined, out.error.issues);
    }
    log.provider("solana", method, Date.now() - startedAt);
    return out.data;
  }
}

async function rpcCall<T extends z.ZodTypeAny>(
  method: string,
  params: unknown[],
  schema: T,
  opts: RpcOpts = {},
): Promise<z.output<T>> {
  return rpcGate.run(async () => {
    try {
      return await postRpc(rpcUrl(), method, params, schema, opts);
    } catch (err) {
      // keyless egress failover (public RPC endpoints block cloud/worker IPs)
      const fb = fallbackRpcUrl();
      if (fb && err instanceof ProviderError && (err.status === 403 || /blocked/i.test(err.message))) {
        log.warn("rpc failover", { method, to: "official public rpc" });
        return postRpc(fb, method, params, schema, opts);
      }
      throw err;
    }
  });
}

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

/** What an address holds, for telling a reader what they pasted. */
export type AccountKind =
  | { kind: "mint"; mint: MintVerification }
  | { kind: "missing" }
  /** a token account (a holder's balance); `mint` is the token it holds */
  | { kind: "token-account"; mint: string }
  | { kind: "wallet" }
  | { kind: "program" }
  | { kind: "other" };

/**
 * Read an address and say what it is. Cached 60s (value + provenance
 * timestamp): decimals/authorities are effectively immutable, supply is
 * display-only within the freshness window, and every caller (mint page,
 * quote, ladder, report) reuses it.
 */
export async function inspectAccount(address: string): Promise<AccountKind> {
  return cached(`solana:account:${address}`, 60_000, async (): Promise<AccountKind> => {
    const result = await rpcCall("getAccountInfo", [address, { encoding: "jsonParsed" }], AccountInfo);
    const value = result.value;
    if (!value) return { kind: "missing" };
    // Data that says it is a mint or a token account must parse as one; a
    // malformed answer is an upstream fault, never "not a mint".
    const type = parsedType(value.data);
    if (type === "mint") {
      const mint = ParsedMintData.safeParse(value.data);
      if (!mint.success) throw new ProviderError("rpc:getAccountInfo → response schema mismatch", undefined, mint.error.issues);
      const info = mint.data.parsed.info;
      return {
        kind: "mint",
        mint: {
          address,
          exists: true,
          program: tokenProgramName(value.owner),
          decimals: info.decimals,
          supplyRaw: info.supply,
          mintAuthority: info.mintAuthority ?? null,
          freezeAuthority: info.freezeAuthority ?? null,
          isInitialized: info.isInitialized,
          provenance: rpcProvenance(),
        } satisfies MintVerification,
      };
    }
    if (type === "account") {
      const account = ParsedTokenAccountData.safeParse(value.data);
      if (!account.success) throw new ProviderError("rpc:getAccountInfo → response schema mismatch", undefined, account.error.issues);
      return { kind: "token-account", mint: account.data.parsed.info.mint };
    }
    if (value.executable) return { kind: "program" };
    if (value.owner === SYSTEM_PROGRAM) return { kind: "wallet" };
    return { kind: "other" };
  });
}

function parsedType(data: unknown): unknown {
  if (!data || typeof data !== "object" || !("parsed" in data)) return undefined;
  const parsed = (data as { parsed: unknown }).parsed;
  return parsed && typeof parsed === "object" && "type" in parsed ? (parsed as { type: unknown }).type : undefined;
}

/** Verify a mint account; null when the address holds no mint. */
export async function verifyMint(address: string): Promise<MintVerification | null> {
  const account = await inspectAccount(address);
  return account.kind === "mint" ? account.mint : null;
}

const UINT_RE = /^\d+$/;

/**
 * Top-20 token accounts (NOT beneficial owners — labeled as such everywhere).
 * Largest-accounts and supply are independent reads, so they run in
 * parallel (gate-spaced starts). Holder data is supplementary: a single
 * attempt per endpoint (no multi-second retry storm against public RPCs
 * that 429 this method persistently), failures cached briefly (120s) so
 * repeat visitors don't repay the cost, successes cached 10 minutes.
 * Returns null when upstream is unavailable; callers degrade honestly.
 */
export async function topTokenAccounts(
  mint: string,
): Promise<{ accounts: HolderAccount[]; retrievedAt: number } | null> {
  if (!holderSnapshotSupported()) return null;
  const key = `solana:holders:${mint}`;
  const hit = cacheGetWithMeta<HolderAccount[] | null>(key);
  if (hit !== undefined) {
    return hit.value === null ? null : { accounts: hit.value, retrievedAt: hit.retrievedAt };
  }
  try {
    // Keyed RPCs (Helius / explicit private RPC) can answer this method and
    // get one retry for a transient fault; public RPCs refuse it persistently,
    // so they still make a single attempt.
    const fast = { retries: env.heliusKey || env.solanaRpcUrl ? 1 : 0 };
    const [largest, total] = await Promise.all([
      rpcCall("getTokenLargestAccounts", [mint], LargestAccounts, fast),
      rpcCall("getTokenSupply", [mint], TokenSupply, fast),
    ]);
    const value = largest.value;
    if (!value || !UINT_RE.test(total.value.amount)) {
      cacheSet(key, null, 120_000);
      return null;
    }
    const supply = BigInt(total.value.amount);
    const accounts = value
      .filter((a) => UINT_RE.test(a.amount))
      .map((a) => ({
        address: a.address,
        rawAmount: a.amount,
        sharePct: supply > 0n ? Number((BigInt(a.amount) * 10_000n) / supply) / 100 : 0,
      }))
      .filter((a) => BigInt(a.rawAmount) > 0n);
    const retrievedAt = cacheSet(key, accounts, 600_000);
    return { accounts, retrievedAt };
  } catch (err) {
    log.warn("holders snapshot unavailable", {
      mint,
      error: err instanceof Error ? err.message : String(err),
    });
    cacheSet(key, null, 120_000);
    return null;
  }
}
