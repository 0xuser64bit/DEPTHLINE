import { NextRequest, NextResponse } from "next/server";
import { checkInbound } from "@/lib/rate";

/**
 * Client IP for rate limiting. `cf-connecting-ip` is set by Cloudflare's
 * edge and cannot be spoofed by the client; x-forwarded-for is only
 * trustworthy behind a proxy that overwrites it, so it comes second.
 */
export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

/** Shared inbound guard: per-IP rate limiting + consistent error envelope. */
export function guard(req: NextRequest): NextResponse | null {
  const ip = clientIp(req);
  const { ok, retryAfterS } = checkInbound(ip);
  if (!ok) {
    return NextResponse.json(
      { ok: false, error: { code: "rate_limited", message: "Too many requests — retry shortly." } },
      { status: 429, headers: { "retry-after": String(Math.max(1, retryAfterS)) } },
    );
  }
  return null;
}

export function errorResponse(code: string, message: string, status: number, details?: unknown) {
  return NextResponse.json({ ok: false, error: { code, message, details } }, { status });
}

export function okResponse(data: unknown, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}
