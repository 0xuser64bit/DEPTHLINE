import { JUP, expect, mockProviders, test } from "./support";

test.describe("the search palette", () => {
  test.skip(({ isMobile }) => isMobile, "keyboard shortcuts are a desktop affordance");

  test("opens on ⌘K, traps Tab, and gives focus back on Escape", async ({ page }) => {
    await page.goto("/method");
    const trigger = page.getByRole("button", { name: /Search or paste a mint/ });
    await trigger.focus();
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Search preflights" });
    await expect(dialog).toBeVisible();
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("a pasted mint runs from the palette", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/method");
    await page.keyboard.press("/");
    await page.getByRole("combobox").fill(JUP);
    await expect(page.getByRole("option", { name: /Run a preflight on this mint/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
  });

  test("arrow keys move the active option and Enter opens it", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox").fill("method");
    await expect(page.getByRole("option", { name: /Method reference/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/method");
  });
});
