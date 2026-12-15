import { JUP, encodeFragment, expect, fixture, mockProviders, runButton, test } from "./support";

test.describe("opening an asset", () => {
  test("an address that isn't base58 is refused without asking a provider", async ({ page }) => {
    let asked = false;
    await page.route("**/api/**", (route) => {
      asked = true;
      return route.abort();
    });
    await page.goto("/analyze/not-a-mint");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("That isn’t a Solana mint address");
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
    expect(asked).toBe(false);
  });

  test("a provider outage offers a retry that recovers", async ({ page }) => {
    // down until the reader retries (a flag, not a call count: development
    // mode runs every effect twice)
    let down = true;
    await mockProviders(page);
    await page.route("**/api/mint/**", (route) =>
      down
        ? route.fulfill({ status: 502, json: { ok: false, error: { code: "upstream_unavailable", message: "Solana RPC didn’t answer." } } })
        : route.fulfill({ json: { ok: true, data: fixture.mint } }),
    );
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Couldn’t verify this mint");
    await expect(page.getByText("Solana RPC didn’t answer.")).toBeVisible();
    down = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
    await expect(runButton(page)).toBeEnabled();
  });

  test("a gateway error page is read as an outage, not as a parse error", async ({ page }) => {
    await mockProviders(page);
    await page.route("**/api/mint/**", (route) =>
      route.fulfill({ status: 504, contentType: "text/html", body: "<html>504 Gateway Timeout</html>" }),
    );
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Couldn’t verify this mint");
    await expect(page.getByText("The server didn’t answer in time (HTTP 504). Try again in a moment.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("a dropped connection says so and offers a retry", async ({ page }) => {
    await mockProviders(page, { mint: { abort: true } });
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Couldn’t reach the analysis service");
    await expect(page.getByText("The network is unavailable. Check your connection and try again.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("a token account points to the token it holds", async ({ page }) => {
    await mockProviders(page, {
      mint: {
        status: 422,
        json: {
          ok: false,
          error: { code: "not_a_mint", kind: "token-account", mint: JUP, message: "This address is a token account." },
        },
      },
    });
    await page.goto("/analyze/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This is a token account, not a mint");
    await expect(page.getByRole("link", { name: "Preflight the token it holds" })).toHaveAttribute("href", `/analyze/${JUP}`);
  });

  test("a rate-limited market read retries on its own", async ({ page }) => {
    let limited = true;
    await mockProviders(page);
    await page.route("**/api/market/**", (route) =>
      limited
        ? route.fulfill({
            status: 429,
            json: { ok: false, error: { code: "rate_limited", message: "CoinGecko’s per-minute budget is spent.", retryAfterS: 2 } },
          })
        : route.fulfill({ json: { ok: true, data: fixture.market } }),
    );
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByText(/Retrying on its own in \d s\./)).toBeVisible();
    // the budget clears; no click is needed to pick it up
    limited = false;
    await expect(page.getByRole("complementary").getByText("Pool reserves")).toBeVisible({ timeout: 6_000 });
  });

  test("leaving while the mint is being verified cancels the request", async ({ page }) => {
    await mockProviders(page, { mint: { delay: 8_000 } });
    // the request is made from an effect, so once it is out the page is hydrated
    const asked = page.waitForRequest(/\/api\/mint\//);
    await page.goto(`/analyze/${JUP}`);
    await asked;
    const cancelled = page.waitForEvent("requestfailed", {
      predicate: (r) => r.url().includes("/api/mint/"),
      timeout: 4_000,
    });
    await page.getByRole("link", { name: "Depthline home" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Prove it can be sold");
    expect((await cancelled).failure()?.errorText).toMatch(/abort/i);
  });

  test("pools on the same venue are told apart by name, not only by sight", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    const pools = page.getByRole("complementary").getByRole("link", { name: /pool with .* in reserves/ });
    await expect(pools).toHaveCount(5);
    // four of the five largest JUP pools are on meteora
    await expect(pools.first()).toHaveAccessibleName(
      "meteora pool with $1,368,130 in reserves, on GeckoTerminal (opens in a new tab)",
    );
    const names = await pools.evaluateAll((links) => links.map((a) => a.getAttribute("aria-label")));
    expect(new Set(names).size).toBe(names.length);
  });

  test("a damaged shared link opens the live asset and says so", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}#r1.this-is-not-a-reading`);
    await expect(page.getByText("That shared link couldn’t be read, so this is the live asset.", { exact: false })).toBeVisible();
    await expect(runButton(page)).toHaveText("Run preflight");
  });

  test("opening a shared reading spends no live provider reads", async ({ page }) => {
    const report = (fixture.ladder.at(-1) as { report: Record<string, unknown> }).report;
    const fragment = await encodeFragment(report);
    const asked: string[] = [];
    await page.route("**/api/**", (route) => {
      asked.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    await page.goto(`/analyze/${JUP}#${fragment}`);
    await expect(page.locator("#reading-h")).toHaveText("All $50,000 sells within your 5% limit.");
    await expect(runButton(page)).toHaveText("Run again");
    await page.waitForTimeout(250);
    expect(asked).toEqual([]);
  });

  test("a refused re-run from a shared reading keeps its dossier", async ({ page }) => {
    const report = (fixture.ladder.at(-1) as { report: Record<string, unknown> }).report;
    const fragment = await encodeFragment(report);
    const asked: string[] = [];
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      asked.push(path);
      if (path === "/api/ladder") {
        return route.fulfill({
          status: 429,
          json: { ok: false, error: { code: "too_many_runs", message: "Two runs from your network are already going." } },
        });
      }
      return route.abort();
    });
    await page.goto(`/analyze/${JUP}#${fragment}`);
    await expect(page.locator("#reading-h")).toHaveText("All $50,000 sells within your 5% limit.");
    await runButton(page).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Too many runs at once");
    // the reading came from the stored report; its dossier snapshot must not vanish
    await expect(page.getByRole("complementary").getByText("Pool reserves")).toBeVisible();
    expect(asked).toEqual(["/api/ladder"]);
  });

  test("opening a stored report by id only reads that report", async ({ page }) => {
    const report = (fixture.ladder.at(-1) as { report: Record<string, unknown> }).report;
    const asked: string[] = [];
    await page.route("**/api/**", (route) => {
      const url = new URL(route.request().url());
      asked.push(url.pathname);
      if (url.pathname === "/api/report") return route.fulfill({ json: { ok: true, data: { id: "abcdefghijkl", report } } });
      return route.abort();
    });
    await page.goto(`/analyze/${JUP}?report=abcdefghijkl`);
    await expect(page.locator("#reading-h")).toHaveText("All $50,000 sells within your 5% limit.");
    await page.waitForTimeout(250);
    expect(asked).toEqual(["/api/report"]);
  });

  test("a scenario in the address is the question asked", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}?exposure=250000&constraint=3&ladder=1000,10000,250000`);
    await expect(page.getByRole("textbox", { name: "Exposure to sell, in USD" })).toHaveValue("$250,000");
    await expect(page.getByRole("textbox", { name: "Execution cost limit, in percent" })).toHaveValue("3%");
    await expect(page.getByText("3 sizes, $1k to $250k", { exact: false })).toBeVisible();
  });
});
