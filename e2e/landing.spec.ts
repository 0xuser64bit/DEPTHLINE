import { JUP, expect, mockProviders, test } from "./support";

test.describe("the landing", () => {
  test("pasting a mint opens its preflight", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/");
    const field = page.getByRole("textbox", { name: "Token mint address" });
    await field.focus();
    await page.evaluate((mint) => {
      const data = new DataTransfer();
      data.setData("text", `  ${mint}\n`);
      document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, JUP);
    await expect(page).toHaveURL(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
  });

  test("a malformed address is refused at the field, which says why", async ({ page }) => {
    await page.goto("/");
    const field = page.getByRole("textbox", { name: "Token mint address" });
    await field.fill("0xdeadbeef");
    await field.press("Enter");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("That isn’t a valid Solana mint. Addresses are base58, 32–44 characters.");
    await expect(page).toHaveURL("/");
  });

  test("a visited asset is offered as a place to pick up", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Pick up where you left off" })).toBeVisible();
    await expect(page.getByRole("link", { name: /JUP\s+just now/ })).toHaveAttribute("href", `/analyze/${JUP}`);
  });
});
