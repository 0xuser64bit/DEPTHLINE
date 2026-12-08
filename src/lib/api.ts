import { NextRequest, NextResponse } from "next/server";
import { checkInbound } from "@/lib/rate";

/**
 * Client IP for rate limiting. Only edge-set headers are trusted:
 * Cloudflare sets `cf-connecting-ip`, Vercel sets its own forwarded header
 * and `x-real-ip`. The generic `x-forwarded-for` is last because a client
 * can prepend arbitrary addresses to it when no proxy overwrites it.
 */
export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}

/** Provider data is point-in-time; nothing under /api may be reused stale. */
const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Structured validation issues are safe to return. Raw upstream error
 * strings can carry URLs, keys or internals, so they stay server-side in
 * production and are only echoed in development.
 */
function safeDetails(details: unknown): unknown | undefined {
  if (details === undefined) return undefined;
  if (Array.isArray(details)) return details;
  return process.env.NODE_ENV === "production" ? undefined : details;
}

/** Shared inbound guard: per-IP rate limiting + consistent error envelope. */
export function guard(req: NextRequest): NextResponse | null {
  const ip = clientIp(req);
  const { ok, retryAfterS } = checkInbound(ip);
  if (!ok) {
    return NextResponse.json(
      { ok: false, error: { code: "rate_limited", message: "Too many requests — retry shortly." } },
      { status: 429, headers: { ...NO_STORE, "retry-after": String(Math.max(1, retryAfterS)) } },
    );
  }
  return null;
}

export function errorResponse(code: string, message: string, status: number, details?: unknown) {
  return NextResponse.json(
    { ok: false, error: { code, message, details: safeDetails(details) } },
    { status, headers: NO_STORE },
  );
}

export function okResponse(data: unknown, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, { ...init, headers: { ...NO_STORE, ...init?.headers } });
}
