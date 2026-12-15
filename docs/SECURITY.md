# Security — DEPTHLINE

## 1. Credential handling

| Key | Scope | Handling |
|---|---|---|
| `COINGECKO_API_KEY` | server | Route Handlers only; never sent to browser; never in client bundles |
| `JUPITER_API_KEY` | server | Same |
| `HELIUS_API_KEY` | server | Same |

- Keys are read only in server code (`src/lib/env.ts` — `server-only`, excluded from client graphs by
  the bundler).
- `.env.example` documents every var with placeholder values. Real keys never committed (`.gitignore`
  blocks `.env*` except the example). Deployment: Vercel project environment variables (Cloudflare
  Worker secrets for the Workers alternative).
- Keyless fallbacks exist for every provider so the app runs with zero secrets (weaker rate limits,
  fewer features — reflected honestly in provenance).
- Raw upstream errors are not echoed in production `details`; logging is structured and
  server-side.

## 2. Read-only posture

- No wallet connection, no signing, no keypairs anywhere in the codebase.
- The only Solana calls are reads: JSON-RPC `getAccountInfo`, `getTokenSupply`,
  `getTokenLargestAccounts`, plus HTTP GETs.
- Jupiter `/swap/v2/build` returns raw swap instructions; they are discarded. We never build, sign,
  or send transactions. The fixed `taker` pubkey required by the quote endpoint is quote context
  only, not a wallet.

## 3. Input validation and abuse surface

- All route inputs are Zod-validated:
  - `SolanaAddress`: canonical 32-byte base58 — charset check plus `@scure/base` decode/encode
    round-trip (`src/lib/addr.ts`); same check runs client-side before firing requests.
  - USD sizes/exposure: `0 < s ≤ 1e9`; impact constraint `0.05 ≤ p ≤ 100`; ladder 1–12 sizes;
    slippage integer `1..1000` bps; collateral and debt mints must differ; engines bounded to known
    enum values.
  - Scenario URL parameters are bounded, deduplicated and sorted; malformed shared fragments are
    validated by `AnalysisReportSchema` before rendering.
- Outbound URLs are constructed from whitelisted provider base URLs (env overrides) plus validated
  params — no user-supplied URLs are ever fetched (SSRF-safe by construction).
- Inbound rate limiting per IP (`src/lib/rate.ts`): token bucket (capacity 45, refill 0.9/s) and a
  cap of 2 concurrent ladder runs per IP. The client IP is read from the deployment platform's own
  edge header first (Vercel's `x-vercel-forwarded-for` on Vercel, `cf-connecting-ip` on Cloudflare),
  so a spoofed copy of the other platform's header cannot rotate the bucket; fallbacks are
  `x-real-ip`, the last `x-forwarded-for` hop, then `local`.
- JSON mutation bodies are capped at 256 KB while streaming (not only by `Content-Length`), so
  chunked payloads cannot bypass the limit. Mutations require `application/json`.

## 4. Data integrity and honesty controls

- Provenance on every displayed reading (taxonomy in [CALCULATIONS.md](CALCULATIONS.md) §10).
- Provider responses Zod-parsed; schema mismatch ⇒ provider failure, not coercion.
- Mint decimals come from the onchain-verified mint account; provider mismatches are excluded.
- Report assembly is server-side and fail-closed: mints, decimals and reference prices are
  re-verified; token/market/concentration are re-read server-side; derived numbers are recomputed
  from raw quote outputs rather than accepted from client calculations.
- No synthetic/demo data in live readings: test doubles live in `*.test.ts` and Playwright fixtures
  only. The landing and method pages show an explicitly labelled illustrative example; the app has
  no mock mode.
- Templated deterministic findings only — no LLM text, no unverifiable claims.
- CSV exports neutralize spreadsheet formula injection for text cells (`src/lib/export.ts`).

## 5. Content security

- No user-controlled HTML is rendered. The only `dangerouslySetInnerHTML` is the static pre-paint
  theme script built from constants in `src/lib/theme.ts` (no user input).
- CSP and headers are set in `next.config.ts`: `default-src 'self'`; `script-src 'self'
  'unsafe-inline'` (`'unsafe-eval'` in development only, because Next ships inline
  bootstrap/flight scripts); `style-src 'self' 'unsafe-inline'`; `img-src 'self' https: data:` (token
  icons are the single remote resource); `font-src 'self' data:`; `connect-src 'self'`;
  `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`. Also
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, HSTS,
  `Permissions-Policy` restrictions, and `poweredByHeader: false`.
- External links (explorers, docs) are user-visible plain anchors with `rel="noreferrer"` — no
  redirects or embeds.

## 6. Financial-claim hygiene

Reports carry a fixed non-endorsement block: not an oracle, not an LTV recommendation, quotes are
snapshots, capacity is observed-only, concentration is account-level. The product never calls a
token "safe"/"risky" — it reports observed evidence under the chosen assumptions.

## 7. Threat notes

- **Upstream compromise** (provider returns malicious data): Zod schemas bound shape; cross-checks
  (mint decimals vs provider decimals) flag mismatch rather than blending; provider text is escaped
  by React and CSV cells are neutralized.
- **Quota exhaustion / DoS-by-usage**: per-IP limits + concurrent-run cap; graceful 429s; keyless
  mirror cooldown and stale-if-error.
- **No PII stored**: no accounts, no tracking cookies; recent preflights are kept only in browser
  `localStorage` (validated on read); share links carry the report in the URL fragment or in the
  short-lived in-memory server store.
