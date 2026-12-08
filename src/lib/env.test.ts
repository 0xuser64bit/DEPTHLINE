import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadEnv() {
  vi.resetModules();
  return (await import("./env")).env;
}

describe("site URL resolution", () => {
  it("normalizes a scheme-less explicit URL to an origin", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "depthline.example.com/");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    expect((await loadEnv()).siteUrl).toBe("https://depthline.example.com");
  });

  it("keeps an explicit http origin (local preview)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3111/");
    expect((await loadEnv()).siteUrl).toBe("http://localhost:3111");
  });

  it("falls back to the Vercel production domain, then localhost", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "depthline.vercel.app");
    vi.stubEnv("VERCEL_URL", "depthline-abc.vercel.app");
    expect((await loadEnv()).siteUrl).toBe("https://depthline.vercel.app");

    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    expect((await loadEnv()).siteUrl).toBe("http://localhost:3000");
  });

  it("ignores a malformed explicit override", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://[bad");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    expect((await loadEnv()).siteUrl).toBe("http://localhost:3000");
  });
});
