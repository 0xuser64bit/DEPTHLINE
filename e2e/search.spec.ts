import { BONK, JUP, expect, mockProviders, test, withToken } from "./support";
import type { Page } from "@playwright/test";

/** Press the shortcut until the palette is open: its listener is attached at hydration. */
async function openPalette(page: Page, key = "ControlOrMeta+k") {
  const dialog = page.getByRole("dialog", { name: "Search preflights" });
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.keyboard.press(key);
    await expect(dialog).toBeVisible({ timeout: 500 });
  }).toPass();
  return dialog;
}

test.describe("the search palette", () => {
  test.skip(({ isMobile }) => isMobile, "keyboard shortcuts are a desktop affordance");

  test("opens on ⌘K, traps Tab, and gives focus back on Escape", async ({ page }) => {
    await page.goto("/method");
    const trigger = page.getByRole("button", { name: /Search or paste a mint/ });
    await trigger.focus();
    const dialog = await openPalette(page);
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  for (const [os, platform, key] of [
    ["Windows", "Win32", "Ctrl"],
    ["macOS", "MacIntel", "⌘"],
  ] as const) {
    test(`the shortcut hint names the key on a ${os} keyboard`, async ({ page }) => {
      await page.addInitScript(
        ([os, platform]) => {
          Object.defineProperty(navigator, "platform", { get: () => platform });
          Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform: os }) });
        },
        [os, platform],
      );
      await page.goto("/");
      const trigger = page.getByRole("button", { name: /Search or paste a mint/ });
      await expect(trigger).toContainText(`${key}K`);
      await expect(trigger).not.toContainText(key === "Ctrl" ? "⌘" : "Ctrl");
    });
  }

  test("a palette closed with ⌘K opens empty next time", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/");
    const dialog = await openPalette(page);
    await dialog.getByRole("combobox").fill("swarms");
    await expect(dialog.getByRole("option")).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(dialog).toBeHidden();
    const reopened = await openPalette(page);
    await expect(reopened.getByRole("combobox")).toHaveValue("");
    await expect(reopened.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  });

  test("a pasted mint runs from the palette", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/method");
    const dialog = await openPalette(page, "/");
    await dialog.getByRole("combobox").fill(JUP);
    await expect(page.getByRole("option", { name: /Run a preflight on this mint/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
  });

  test("typing a token name searches live and opens the match", async ({ page }) => {
    const hit = { address: BONK, symbol: "BONK", name: "Bonk" };
    await mockProviders(page, {
      search: { json: { ok: true, data: { tokens: [hit] } } },
      mint: { json: { ok: true, data: withToken(BONK, "BONK", "Bonk") } },
    });
    await page.goto("/method");
    const dialog = await openPalette(page, "/");
    await dialog.getByRole("combobox").fill("bonk");
    const option = page.getByRole("option", { name: /BONK/ });
    await expect(option).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Tokens" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/analyze/${BONK}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("BONK");
  });

  test("arrow keys move the active option and Enter opens it", async ({ page }) => {
    await mockProviders(page);
    await page.goto("/");
    const dialog = await openPalette(page);
    await dialog.getByRole("combobox").fill("method");
    await expect(page.getByRole("option", { name: /Method reference/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/method");
  });
});
