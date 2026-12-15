import { expect, test as base, type Page } from "@playwright/test";
import jup from "./fixtures/jup.json" with { type: "json" };

/**
 * The browser suite runs against the real app with every provider call
 * answered from a recorded JUP reading, so each journey is deterministic and
 * no test spends a provider's rate limit. The ladder stream is served from a
 * page-side fetch shim instead of the network so a test can pace it (a slow
 * run, a cut stream, a malformed line) and stop it mid-way like a reader can.
 */

export const JUP = jup.mint.mint.address;
export const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
export const fixture = jup;

/** The recorded JUP identity, relabelled for another mint (for search-navigation tests). */
export function withToken(address: string, symbol: string, name: string): Json {
  const data = structuredClone(jup.mint) as unknown as {
    mint: { address: string };
    token: Record<string, unknown> | null;
    referencePrice: Record<string, unknown> | null;
  };
  data.mint.address = address;
  if (data.token) {
    data.token.address = address;
    data.token.symbol = symbol;
    data.token.name = name;
  }
  if (data.referencePrice) data.referencePrice.mint = address;
  return data as unknown as Json;
}

type Json = Record<string, unknown>;

export type LadderPlan =
  | { status: number; body?: string; contentType?: string }
  | { events: { line: string; delay?: number }[] };

/** Every event of the recorded run, each landing `delay` ms after the last. */
export function recordedRun(delay = 0, events: Json[] = jup.ladder as Json[]): LadderPlan {
  return { events: events.map((e) => ({ line: JSON.stringify(e), delay })) };
}

/** The recorded run cut after its quotes: no capacity, no reading. */
export function cutRun(rows = 3, delay = 0): LadderPlan {
  const head = (jup.ladder as Json[]).filter((e) => e.type !== "row" && e.type !== "capacity" && e.type !== "report");
  const quoted = (jup.ladder as Json[]).filter((e) => e.type === "row").slice(0, rows);
  return recordedRun(delay, [...head, ...quoted]);
}

/** Encode a report as the self-contained r1. URL fragment the app decodes. */
export async function encodeFragment(report: Json): Promise<string> {
  const stream = new Blob([JSON.stringify(report)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  return `r1.${Buffer.from(bytes).toString("base64url")}`;
}

declare global {
  interface Window {
    __ladderPlans: LadderPlan[];
    __ladderRequests: Json[];
  }
}

/** Serve /api/ladder from the queued plans (the last one repeats). */
async function installLadderShim(page: Page, plans: LadderPlan[]) {
  await page.addInitScript((initial) => {
    window.__ladderPlans = initial;
    window.__ladderRequests = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("/api/ladder")) return realFetch(input, init);
      window.__ladderRequests.push(JSON.parse(String(init?.body ?? "{}")));
      const plan = window.__ladderPlans.length > 1 ? window.__ladderPlans.shift()! : window.__ladderPlans[0];
      const signal = init?.signal ?? undefined;
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      if ("status" in plan) {
        return new Response(plan.body ?? "", {
          status: plan.status,
          headers: { "content-type": plan.contentType ?? "application/json" },
        });
      }
      const enc = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        async start(ctrl) {
          const abort = () => ctrl.error(new DOMException("The operation was aborted.", "AbortError"));
          signal?.addEventListener("abort", abort, { once: true });
          for (const ev of plan.events) {
            if (ev.delay) await new Promise((r) => setTimeout(r, ev.delay));
            if (signal?.aborted) return;
            ctrl.enqueue(enc.encode(ev.line + "\n"));
          }
          signal?.removeEventListener("abort", abort);
          ctrl.close();
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    };
  }, plans);
}

export interface Providers {
  mint?: { status?: number; json?: Json; delay?: number; abort?: boolean };
  market?: { status?: number; json?: Json; delay?: number };
  holders?: { status?: number; json?: Json; delay?: number };
  search?: { status?: number; json?: Json; delay?: number };
  ladder?: LadderPlan[];
}

/** Answer the page's provider routes from the recorded reading (or as told). */
export async function mockProviders(page: Page, p: Providers = {}) {
  const wait = (ms?: number) => (ms ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
  await page.route("**/api/mint/**", async (route) => {
    await wait(p.mint?.delay);
    if (p.mint?.abort) return route.abort("internetdisconnected");
    await route.fulfill({ status: p.mint?.status ?? 200, json: p.mint?.json ?? { ok: true, data: jup.mint } });
  });
  await page.route("**/api/market/**", async (route) => {
    await wait(p.market?.delay);
    await route.fulfill({ status: p.market?.status ?? 200, json: p.market?.json ?? { ok: true, data: jup.market } });
  });
  await page.route("**/api/holders/**", async (route) => {
    await wait(p.holders?.delay);
    await route.fulfill({ status: p.holders?.status ?? 200, json: p.holders?.json ?? { ok: true, data: jup.holders } });
  });
  await page.route("**/api/search**", async (route) => {
    await wait(p.search?.delay);
    await route.fulfill({
      status: p.search?.status ?? 200,
      json: p.search?.json ?? { ok: true, data: { tokens: [] } },
    });
  });
  await installLadderShim(page, p.ladder ?? [recordedRun(40)]);
}

/** Fails the test on any uncaught page error or console error it did not expect. */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        // an HTTP error status a test injected is logged by the browser itself
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text());
      });
      await use(errors);
      expect(errors, "console errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const runButton = (page: Page) => page.locator("[data-run-button]");
export const exposureField = (page: Page) => page.getByRole("textbox", { name: "Exposure to sell, in USD" });
export const limitField = (page: Page) => page.getByRole("textbox", { name: "Execution cost limit, in percent" });
