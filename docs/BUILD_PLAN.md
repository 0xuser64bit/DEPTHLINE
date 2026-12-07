# BUILD_PLAN — execution order with verification gates

## Execution record — commits 2 → 13 (each verified before the next)

Historical build record for v1; the shipped implementation is described by
ARCHITECTURE.md, API_DESIGN.md, and CALCULATIONS.md.

| # | Commit | Contents | Gate |
|---|---|---|---|
| 2 | spec | PRD, ARCHITECTURE, DATA_MODEL, CALCULATIONS, API_DESIGN, SECURITY, BUILD_PLAN | docs complete, cross-consistent |
| 3 | scaffold | Next.js (App Router) + TS strict + Tailwind v4 + design tokens + base UI kit (Button/Input/Badge/Stat/Provenance) + env module + Zod schemas + cache + rate limiter + logger | `pnpm build` passes; app boots; strict TS clean |
| 4 | provider: solana | JSON-RPC adapter (Helius/public fallback), mint verify, holders; Zod schemas | adapter unit tests with fixtures; live smoke vs public RPC |
| 5 | provider: coingecko | onchain token/pools/ohlcv/holders adapter + keyless mirror fallback | unit tests + live smoke (keyless mirror) |
| 6 | provider: jupiter | price v3, token search, `/swap/v2/build` + `/swap/v2/order` quotes; rate-header pacing | unit tests + live smoke on 3 tier assets |
| 7 | calc engine | pure functions per CALCULATIONS.md + vitest suite (decimal normalization, shortfall, capacity bounding, freshness, failures, stablecoin deviation) | 100% of edge cases in CALCULATIONS §8 pass |
| 8 | api routes | /api/mint, /api/market, /api/holders, /api/ladder (NDJSON), /api/report | curl smoke; failure cases honest |
| 9 | ui shell | landing, asset search/selection, design system finalized | responsive; premium visual bar |
| 10 | ui workflow | overview → market intelligence → scenario builder → live ladder stream → assessment | full workflow on JUP/WIF/swarms with real data |
| 11 | report | evidence report view, export (JSON/copy/share), print | export self-contained |
| 12 | tests+hardening | failure-state UI (CG down, no route, no holders, invalid mint, 429), fixtures, e2e script | all CALCULATIONS §8 cases pass |
| 13 | deploy+docs | wrangler config, README, .env.example, demo script, attribution | deployed on Cloudflare free; zero secrets in repo |

## Definition of done per stage

- Type-check + build clean; new code has tests where logic is non-trivial.
- Every feature honestly handles its failure modes (CALCULATIONS §8).
- Documentation updated in the same commit as behavior it describes.

## Explicit de-scoping decisions recorded

- No user accounts, no DB (stateless + in-memory share links, TTL'd).
- No WebSocket (ladder via NDJSON fetch streaming is sufficient).
- No multi-network (Solana mainnet only, per brief).
- No liquidity_events in v1 UI unless Analyst key present (feature-flagged).
- No custom Solana programs, no onchain writes of any kind.
