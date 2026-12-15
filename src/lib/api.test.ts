import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

function req(headers: Record<string, string>) {
  return new NextRequest("http://test/api/market/x", { headers });
}

async function loadClientIp() {
  return (await import("./api")).clientIp;
}

describe("clientIp", () => {
  it("trusts Vercel's edge header over a spoofed Cloudflare header on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.resetModules();
    const clientIp = await loadClientIp();
    expect(clientIp(req({ "x-vercel-forwarded-for": "203.0.113.9", "cf-connecting-ip": "1.2.3.4" }))).toBe("203.0.113.9");
  });

  it("trusts Cloudflare's edge header over a spoofed Vercel header elsewhere", async () => {
    vi.stubEnv("VERCEL", "");
    vi.resetModules();
    const clientIp = await loadClientIp();
    expect(clientIp(req({ "cf-connecting-ip": "198.51.100.7", "x-vercel-forwarded-for": "9.9.9.9" }))).toBe(
      "198.51.100.7",
    );
  });

  it("falls back to x-real-ip, the last x-forwarded-for hop, then local", async () => {
    vi.stubEnv("VERCEL", "");
    vi.resetModules();
    const clientIp = await loadClientIp();
    expect(clientIp(req({ "x-real-ip": "192.0.2.5" }))).toBe("192.0.2.5");
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 198.51.100.4, 192.0.2.8" }))).toBe("192.0.2.8");
    expect(clientIp(req({}))).toBe("local");
  });
});

describe("readJsonBody", () => {
  function post(body: string) {
    return new NextRequest("http://test/api/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
  }

  it("parses JSON under the cap", async () => {
    const { readJsonBody } = await import("./api");
    await expect(readJsonBody(post('{"a":1}'))).resolves.toEqual({ ok: true, body: { a: 1 } });
  });

  it("rejects malformed JSON", async () => {
    const { readJsonBody } = await import("./api");
    const r = await readJsonBody(post("{nope"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(400);
  });

  it("rejects a body over the byte cap even without a Content-Length header", async () => {
    const { readJsonBody } = await import("./api");
    const r = await readJsonBody(post(JSON.stringify({ text: "x".repeat(200) })), 64);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.response.status).toBe(413);
  });
});
