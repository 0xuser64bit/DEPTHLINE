# SECURITY — DEPTHLINE

## 1. Credential handling

| Key | Scope | Handling |
|---|---|---|
| `COINGECKO_API_KEY` | server | Route Handlers only; never sent to browser; never in client bundles |
| `JUPITER_API_KEY` | server | Same |
| `HELIUS_API_KEY` | server | Same |

- Keys read exclusively in server code (`src/lib/env.ts` — server-only module, marked
  so bundlers exclude it from client graphs).
- `.env.example` documents every var with placeholder values. Real keys never committed
  (`.gitignore` blocks `.env*` except example). Deployment: Cloudflare Worker secrets.
- Keyless fallbacks exist for every provider so the app runs with zero secrets (weaker
  rate limits, fewer features — reflected honestly in provenance).

## 2. Read-only posture

- No wallet connection, no signing, no keypairs anywhere in the codebase.
- The only Solana writes we could perform are none — adapters use JSON-RPC reads
  (`getAccountInfo`, `getTokenSupply`, `getTokenLargestAccounts`) and HTTP GETs.
- Jupiter `/build` returns raw instructions we discard; we never build, sign, or send
  transactions. `taker` param is a neutral quoted pubkey (documented), not a wallet.

## 3. Input validation & abuse surface

- All route inputs Zod-validated (base58 mint checks via `@scure/base`, 32-byte
  length; USD sizes 0 < s ≤ 10^9; ladder ≤ 12 sizes; slippage 1..1000 bps).
- Mint addresses are case-normalized only through base58 decode/encode (canonical
  bytes comparison) — no string trusting.
- Outbound URLs are constructed from whitelisted provider bases + validated params —
  no user-supplied URLs are ever fetched (SSRF-safe by construction).
- Inbound rate limiting per IP (API_DESIGN §Rate limiting) protects upstream quotas.

## 4. Data integrity & honesty controls

- Provenance on every displayed number (taxonomy in CALCULATIONS §10).
- Provider responses Zod-parsed; schema mismatch ⇒ provider failure, not coercion.
- Supply used in concentration ratios is the onchain-verified supply.
- No synthetic/demo data can enter live views: fixtures exist only under `src/test/`
  and are used exclusively by tests. The UI has no mock mode.
- Templated deterministic findings only — no LLM text, no unverifiable claims.

## 5. Content security

- No `dangerouslySetInnerHTML` anywhere; icons/socials rendered as text or `<img>`
  with `referrerPolicy="no-referrer"`.
- CSP via headers (default-src 'self'; img-src https:; connect-src 'self') in
  `next.config.ts` (deployment applies same via Cloudflare `_headers`).
- External links (explorers, docs) are user-visible plain anchors — no redirects.

## 6. Financial-claim hygiene

Reports include a fixed non-endorsement block: not an oracle, not an LTV
recommendation, quotes are snapshots, capacity is observed-only, concentration is
account-level. The product never states a token is "safe"/"risky" — it reports
observed evidence under the user's chosen assumptions.

## 7. Threat notes

- Upstream compromise (provider returns malicious data): Zod schemas bound shape;
  cross-checks (mint decimals vs provider decimals) flag mismatch rather than blending.
- Quota exhaustion / DoS-by-usage: per-IP limits + concurrent-run cap; graceful 429s.
- No PII stored: no accounts, no tracking cookies; share links store only the
  report object in memory.
