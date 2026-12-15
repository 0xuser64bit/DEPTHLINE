import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { checkInbound } from "@/lib/rate";

/**
 * Client IP for rate limiting. Only the edge header of the platform this
 * deployment runs on is trusted first: Vercel overwrites
 * `x-vercel-forwarded-for`, Cloudflare overwrites `cf-connecting-ip`. The
 * other platform's header is checked after it, because a client can send a
 * spoofed copy of a header our edge does not own. `x-real-ip` and the last
 * `x-forwarded-for` hop are fallbacks; the first hop is client-controlled
 * behind a proxy.
 */
export function clientIp(req: NextRequest): string {
  const headers = req.headers;
  const vercel = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  const cf = headers.get("cf-connecting-ip")?.trim();
  const platform = env.isVercel ? vercel || cf : cf || vercel;
  if (platform) return platform;
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((hop) => hop.trim())
    .filter(Boolean)
    .pop();
  if (forwarded) return forwarded;
  return "local";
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

/** Largest legitimate request body is a report with ≤64 quote rows. */
const MAX_BODY_BYTES = 256_000;

/**
 * Read a JSON request body with a hard byte cap. guard() rejects an
 * over-sized Content-Length, but a chunked body carries none; counting bytes
 * as they stream keeps a large body from being buffered whole.
 */
export async function readJsonBody(
  req: NextRequest,
  maxBytes = MAX_BODY_BYTES,
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  if (!req.body) return { ok: false, response: errorResponse("invalid_body", "Request body must be valid JSON.", 400) };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, response: errorResponse("payload_too_large", "Request body is too large.", 413) };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, response: errorResponse("invalid_body", "Request body must be valid JSON.", 400) };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, response: errorResponse("invalid_body", "Request body must be valid JSON.", 400) };
  }
}

/**
 * Shared inbound guard: per-IP rate limiting, content-type and size limits
 * for mutations, plus a consistent error envelope. Requiring JSON blocks
 * cross-site form posts (a form cannot set application/json without a
 * preflight this app never answers).
 */
export function guard(req: NextRequest): NextResponse | null {
  const ip = clientIp(req);
  const { ok, retryAfterS } = checkInbound(ip);
  if (!ok) {
    return NextResponse.json(
      { ok: false, error: { code: "rate_limited", message: "Too many requests — retry shortly." } },
      { status: 429, headers: { ...NO_STORE, "retry-after": String(Math.max(1, retryAfterS)) } },
    );
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    const contentType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (contentType !== "application/json") {
      return NextResponse.json(
        { ok: false, error: { code: "unsupported_media_type", message: "Send application/json." } },
        { status: 415, headers: NO_STORE },
      );
    }
    const length = Number(req.headers.get("content-length"));
    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: { code: "payload_too_large", message: "Request body is too large." } },
        { status: 413, headers: NO_STORE },
      );
    }
  }
  return null;
}

/** `fields` are part of the public error (unlike `details`, which production strips). */
export function errorResponse(
  code: string,
  message: string,
  status: number,
  details?: unknown,
  fields?: Record<string, string>,
  headers?: Record<string, string>,
) {
  return NextResponse.json(
    { ok: false, error: { code, message, ...fields, details: safeDetails(details) } },
    { status, headers: { ...NO_STORE, ...headers } },
  );
}

export function okResponse(data: unknown, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, { ...init, headers: { ...NO_STORE, ...init?.headers } });
}
