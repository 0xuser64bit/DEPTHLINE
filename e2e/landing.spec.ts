import { BONK, JUP, expect, mockProviders, test, withToken } from "./support";

const BONK_HIT = { address: BONK, symbol: "BONK", name: "Bonk", usdPrice: 0.0000017 };

test.describe("the landing", () => {
  test("pasting a mint opens its preflight", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/");
    const field = page.getByRole("combobox", { name: "Token mint or token name" });
    await field.focus();
    await page.evaluate((mint) => {
      const data = new DataTransfer();
      data.setData("text", `  ${mint}\n`);
      document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, JUP);
    await expect(page).toHaveURL(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
  });

  test("a malformed address says why at the field and stays put", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/");
    const field = page.getByRole("combobox", { name: "Token mint or token name" });
    await field.fill("0xdeadbeef");
    await field.press("Enter");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "No Solana token matches “0xdeadbeef”. Check the spelling, or paste its mint address.",
    );
    await expect(page).toHaveURL("/");
  });

  test("typing a token name offers live matches and opens the chosen one", async ({ page }) => {
    await mockProviders(page, {
      search: { json: { ok: true, data: { tokens: [BONK_HIT] } } },
      mint: { json: { ok: true, data: withToken(BONK, "BONK", "Bonk") } },
    });
    await page.goto("/");
    const field = page.getByRole("combobox", { name: "Token mint or token name" });
    await field.fill("bonk");
    const option = page.getByRole("option", { name: /BONK/ });
    await expect(option).toBeVisible();
    await expect(option).toContainText("$0.0000017");
    await option.click();
    await expect(page).toHaveURL(`/analyze/${BONK}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("BONK");
  });

  test("Enter while a name lookup is still in flight runs its first match", async ({ page }) => {
    await mockProviders(page, {
      search: { delay: 350, json: { ok: true, data: { tokens: [BONK_HIT] } } },
      mint: { json: { ok: true, data: withToken(BONK, "BONK", "Bonk") } },
    });
    await page.goto("/");
    const field = page.getByRole("combobox", { name: "Token mint or token name" });
    await field.fill("bonk");
    await field.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Searching for" })).toBeVisible();
    await expect(page).toHaveURL(`/analyze/${BONK}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("BONK");
  });

  test("a visited asset is offered as a place to pick up", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Pick up where you left off" })).toBeVisible();
    await expect(page.getByRole("link", { name: /JUP\s+just now/ })).toHaveAttribute("href", `/analyze/${JUP}`);
  });

  test("damaged local history never breaks the page", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "depthline.recent.v1",
        JSON.stringify([
          { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: { evil: true }, name: 7, at: 1 },
          { mint: "../../api/quote", symbol: "X", name: null, at: Date.now() },
          null,
          "junk",
          { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", at: Date.now() },
        ]),
      );
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prove it can be sold before you lend against it.");
    const recent = page.getByRole("list").first().getByRole("link");
    // only well-formed entries are offered, and none links off the analyze route
    for (const href of await recent.evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
      expect(href).toMatch(/^\/analyze\/[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    }
  });
});
