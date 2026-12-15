# SECURITY — DEPTHLINE

## 1. Credential handling

| Key | Scope | Handling |
|---|---|---|
| `COINGECKO_API_KEY` | server | Route Handlers only; never sent to browser; never in client bundles |
| `JUPITER_API_KEY` | server | Same |
| `HELIUS_API_KEY` | server | Same |

- Keys are read only in server code (`src/lib/env.ts` — server-only, excluded from
  client graphs by the bundler).
- `.env.example` documents every var with placeholder values. Real keys never committed
  (`.gitignore` blocks `.env*` except example). Deployment: Vercel project environment
  variables (Cloudflare Worker secrets for the Workers alternative).
- Keyless fallbacks exist for every provider so the app runs with zero secrets (weaker
  rate limits, fewer features — reflected honestly in provenance).

## 2. Read-only posture

- No wallet connection, no signing, no keypairs anywhere in the codebase.
- The only Solana writes we could perform are none — adapters use JSON-RPC reads
  (`getAccountInfo`, `getTokenSupply`, `getTokenLargestAccounts`) and HTTP GETs.
- Jupiter `/build` returns raw instructions we discard; we never build, sign, or send
  transactions. `taker` param is a neutral quoted pubkey (documented), not a wallet.

## 3. Input validation & abuse surface

- All route inputs Zod-validated (`SolanaAddress`: base58 charset, 32–44 chars;
  USD sizes 0 < s ≤ 10^9; ladder ≤ 12 sizes; slippage 1..1000 bps). The client
  additionally byte-round-trip checks addresses via `@scure/base` before firing
  any request; the route schema is the server-side gate.
- Mint addresses are case-normalized only through base58 decode/encode (canonical
  bytes comparison) — no string trusting.
- Outbound URLs are constructed from whitelisted provider bases + validated params —
  no user-supplied URLs are ever fetched (SSRF-safe by construction).
- Inbound rate limiting per IP (API_DESIGN §Rate limiting) protects upstream quotas.
  The client IP is read from the deployment platform's own edge header first
  (Vercel's `x-vercel-forwarded-for` on Vercel, `cf-connecting-ip` on Cloudflare),
  so a spoofed copy of the other platform's header cannot rotate the bucket.
- JSON mutation bodies are capped at 256 KB while streaming (not only by
  Content-Length), so chunked payloads cannot bypass the limit.

## 4. Data integrity & honesty controls

- Provenance on every displayed number (taxonomy in CALCULATIONS §10).
- Provider responses Zod-parsed; schema mismatch ⇒ provider failure, not coercion.
- Supply used in concentration ratios is the onchain-verified supply.
- No synthetic/demo data in live views: test doubles live in `*.test.ts` files only,
  and the UI has no mock mode.
- Templated deterministic findings only — no LLM text, no unverifiable claims.

## 5. Content security

- No `dangerouslySetInnerHTML` anywhere; icons/socials rendered as text or `<img>`
  with `referrerPolicy="no-referrer"`.
- CSP via response headers in `next.config.ts`: `default-src 'self'`;
  `script-src 'self' 'unsafe-inline'` (`'unsafe-eval'` in development only,
  because Next ships inline bootstrap/flight scripts); `img-src 'self' https: data:`
  (token icons are the single remote resource); `object-src 'none'`;
  `base-uri 'self'`; `frame-ancestors 'none'`.
- External links (explorers, docs) are user-visible plain anchors — no redirects.

## 6. Financial-claim hygiene

Reports carry a fixed non-endorsement block: not an oracle, not an LTV
recommendation, quotes are snapshots, capacity is observed-only, concentration is
account-level. The product never calls a token "safe"/"risky" — it reports observed
evidence under your chosen assumptions.

## 7. Threat notes

- Upstream compromise (provider returns malicious data): Zod schemas bound shape;
  cross-checks (mint decimals vs provider decimals) flag mismatch rather than blending.
- Quota exhaustion / DoS-by-usage: per-IP limits + concurrent-run cap; graceful 429s.
- No PII stored: no accounts, no tracking cookies; share links store only the
  report object in memory.
