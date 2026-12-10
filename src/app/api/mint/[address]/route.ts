import { NextRequest } from "next/server";
import { SolanaAddress } from "@/lib/schemas";
import { inspectAccount, type AccountKind } from "@/lib/providers/solana";
import { displayPrice, tokenMeta } from "@/lib/providers/jupiter";
import { fetchTokenIdentity } from "@/lib/analysis/identity";
import { guard, errorResponse, okResponse } from "@/lib/api";
import { jupiterPlanLabel } from "@/lib/env";
import { log } from "@/lib/log";

export async function GET(req: NextRequest, ctx: { params: Promise<{ address: string }> }) {
  const blocked = guard(req);
  if (blocked) return blocked;

  const { address } = await ctx.params;
  const parsed = SolanaAddress.safeParse(address);
  if (!parsed.success) {
    return errorResponse("invalid_address", "Not a valid Solana address (base58, 32 bytes).", 400);
  }

  try {
    // Identity and price do not depend on onchain verification: start all
    // three together. The token search is read once and serves both the
    // identity and (while fresh) the price, so the first frame waits for
    // one Jupiter request rather than two paced ~1–2s apart. CoinGecko's
    // token info arrives with the market read instead (see that route).
    const meta = tokenMeta(address).catch(() => null);
    const [account, token, price] = await Promise.all([
      inspectAccount(address),
      fetchTokenIdentity(address, { meta, info: "fallback" }).catch(() => null),
      meta.then((m) => displayPrice(address, m)).catch(() => null),
    ]);
    if (account.kind !== "mint") return notAMint(account);
    const { mint } = account;
    return okResponse({
      mint,
      token,
      referencePrice: price
        ? {
            mint: address,
            usdPrice: price.usdPrice,
            source: "jupiter-price-v3" as const,
            endpoint: price.endpoint ?? "/price/v3",
            plan: jupiterPlanLabel(),
            retrievedAt: price.retrievedAt,
            blockId: price.blockId !== undefined ? String(price.blockId) : undefined,
            decimals: mint.decimals,
          }
        : null,
    });
  } catch (err) {
    log.error("mint route failed", { address, error: err instanceof Error ? err.message : String(err) });
    return errorResponse("upstream_unavailable", "Onchain verification failed — try again.", 502, String(err instanceof Error ? err.message : err));
  }
}

/**
 * The address is readable but holds no mint. Say what it is instead: a
 * token account (a holder's balance) is the usual mix-up, and it names the
 * mint the reader was after.
 */
function notAMint(account: Exclude<AccountKind, { kind: "mint" }>) {
  switch (account.kind) {
    case "missing":
      return errorResponse("not_found", "No account exists at this address.", 404);
    case "token-account":
      return errorResponse(
        "not_a_mint",
        "This is a token account, a holder’s balance of a token, not the token’s mint.",
        404,
        undefined,
        { kind: account.kind, mint: account.mint },
      );
    case "wallet":
      return errorResponse("not_a_mint", "This is a wallet address, not a token mint.", 404, undefined, {
        kind: account.kind,
      });
    case "program":
      return errorResponse("not_a_mint", "This is a program, not a token mint.", 404, undefined, {
        kind: account.kind,
      });
    case "other":
      return errorResponse("not_a_mint", "This account belongs to a program other than the token programs.", 404, undefined, {
        kind: account.kind,
      });
  }
}
