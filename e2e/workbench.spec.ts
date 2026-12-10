import { JUP, expect, fixture, mockProviders, runButton, test } from "./support";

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
    let calls = 0;
    await mockProviders(page);
    await page.route("**/api/mint/**", (route) => {
      calls += 1;
      return calls === 1
        ? route.fulfill({ status: 502, json: { ok: false, error: { code: "upstream_unavailable", message: "Solana RPC didn’t answer." } } })
        : route.fulfill({ json: { ok: true, data: fixture.mint } });
    });
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Couldn’t verify this mint");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
    await expect(runButton(page)).toBeEnabled();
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
    let calls = 0;
    await mockProviders(page);
    await page.route("**/api/market/**", (route) => {
      calls += 1;
      return calls === 1
        ? route.fulfill({
            status: 429,
            json: { ok: false, error: { code: "rate_limited", message: "CoinGecko’s per-minute budget is spent.", retryAfterS: 2 } },
          })
        : route.fulfill({ json: { ok: true, data: fixture.market } });
    });
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByText(/Retrying on its own in \d s\./)).toBeVisible();
    await expect(page.getByRole("complementary").getByText("Pool reserves")).toBeVisible({ timeout: 6_000 });
    expect(calls).toBe(2);
  });

  test("a damaged shared link opens the live asset and says so", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}#r1.this-is-not-a-reading`);
    await expect(page.getByText("That shared link couldn’t be read, so this is the live asset.", { exact: false })).toBeVisible();
    await expect(runButton(page)).toHaveText("Run preflight");
  });

  test("a scenario in the address is the question asked", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}?exposure=250000&constraint=3&ladder=1000,10000,250000`);
    await expect(page.getByRole("textbox", { name: "Exposure to sell, in USD" })).toHaveValue("$250,000");
    await expect(page.getByRole("textbox", { name: "Execution cost limit, in percent" })).toHaveValue("3%");
    await expect(page.getByText("3 sizes, $1k to $250k", { exact: false })).toBeVisible();
  });
});
