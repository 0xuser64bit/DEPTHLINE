import { JUP, cutRun, exposureField, expect, fixture, limitField, mockProviders, recordedRun, runButton, test } from "./support";

const reading = fixture.ladder.at(-1) as { type: "report"; id: string; report: { capacity: { rows: unknown[] } } };

test.describe("a preflight run", () => {
  test("streams soundings, lands a verdict, and keeps it across a reload", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("JUP");
    await expect(page.getByRole("heading", { name: "No reading yet" })).toBeVisible();

    await runButton(page).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeFocused();
    const verdict = page.locator("#reading-h");
    await expect(verdict).toHaveText("All $50,000 sells within your 5% limit.");
    // focus follows the run to its answer
    await expect(verdict).toBeFocused();
    await expect(page.getByRole("table")).toContainText("$250,000");
    await expect(runButton(page)).toHaveText("Run again");
    await expect(page).toHaveURL(/#r1\./);

    await page.reload();
    await expect(verdict).toHaveText("All $50,000 sells within your 5% limit.");
  });

  test("on a phone the soundings table opens on what each size costs", async ({ page, isMobile }) => {
    test.skip(!isMobile, "only a phone clips the table");
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    await expect(page.locator("#reading-h")).toHaveText("All $50,000 sells within your 5% limit.");

    const table = page.getByRole("region", { name: "Soundings table, scrolls sideways" });
    await table.scrollIntoViewIfNeeded();
    // the size is pinned; the cost of selling it is the next thing in view, not a sideways scroll away
    await expect(table.getByRole("columnheader", { name: "Execution cost" })).toBeInViewport({ ratio: 1 });
    const cost = table.getByRole("row").nth(1).getByRole("cell").nth(1);
    await expect(cost).toBeInViewport({ ratio: 1 });
    await expect(cost).toContainText("0.11%");
  });

  test("an authority address wraps instead of pushing the page sideways", async ({ page, isMobile }) => {
    test.skip(!isMobile, "only a phone is narrower than an address");
    const AUTH = "7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar";
    type Finding = { id: string; severity: string; title: string; body: string; evidence: unknown[] };
    const events = structuredClone(fixture.ladder) as Record<string, unknown>[];
    const { report } = events.at(-1) as { report: { identity: { mint: Record<string, unknown> }; findings: Finding[] } };
    report.identity.mint.freezeAuthority = AUTH;
    report.findings = [
      {
        id: "authority.freeze",
        severity: "caution",
        title: "Freeze authority present",
        body: `${AUTH} can freeze transfers — a direct liquidation blocker.`,
        evidence: [{ label: "freeze authority", provenance: report.identity.mint.provenance, value: AUTH }],
      },
      ...report.findings.filter((f) => f.id !== "authority.freeze-none"),
    ];
    await mockProviders(page, {
      mint: { json: { ok: true, data: { ...fixture.mint, mint: { ...fixture.mint.mint, freezeAuthority: AUTH } } } },
      ladder: [recordedRun(0, events)],
    });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    const finding = page.getByRole("article", { name: /Freeze authority present/ });
    await expect(finding).toContainText(AUTH);
    await expect(finding.getByText("freeze authority", { exact: true })).toBeVisible();
    // a 44-character address has nowhere to break; it must not widen the page
    const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(spill).toBe(0);
  });

  test("Stop keeps the soundings that landed and says no verdict was formed", async ({ page }) => {
    await mockProviders(page, { ladder: [recordedRun(400)] });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    await expect(page.getByText(/^Sounding [1-9] of \d+$/)).toBeVisible();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Run stopped. The soundings shown are partial and no reading was assembled.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Soundings so far" })).toBeFocused();
    await expect(runButton(page)).toBeEnabled();
  });

  test("a question changed after the run marks the reading as answering the old one", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    await expect(page.locator("#reading-h")).toHaveText(/sells within/);

    await limitField(page).fill("2");
    await limitField(page).press("Tab");
    await expect(runButton(page)).toHaveText("Run with these settings");
    await expect(page.getByText("The reading below answers your previous question.")).toBeVisible();
  });

  test("market data that lands after the run does not make the reading stale", async ({ page }) => {
    // the market read is slow, and thin enough that it fits a different
    // ladder; the reader runs before it arrives
    const thin = structuredClone(fixture.market);
    thin.market.totalReserveUsd = 8_000;
    await mockProviders(page, { market: { delay: 2_500, json: { ok: true, data: thin } } });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    await expect(page.locator("#reading-h")).toHaveText(/sells within/);
    // the ladder's hint names the reserves once the market read has landed
    await page.getByRole("button", { name: /Sizes, lanes and slippage/ }).click();
    await expect(page.getByText("Fitting sizes to the $8,000 of pool reserves observed.", { exact: false })).toBeVisible({
      timeout: 5_000,
    });

    await expect(runButton(page)).toHaveText("Run again");
    await expect(page.getByText("The reading below answers your previous question.")).toHaveCount(0);
  });

  test("Escape in a field of the question puts back the value it had", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    const field = exposureField(page);
    await expect(field).toHaveValue("$50,000");
    await field.fill("999");
    await field.press("Escape");
    await expect(field).toHaveValue("$50,000");
    // the reader keeps their place
    await expect(field).toBeFocused();
    await field.press("Tab");
    expect(new URL(page.url()).searchParams.get("exposure")).toBeNull();

    await page.getByRole("button", { name: /Sizes, lanes and slippage/ }).click();
    const sizes = page.getByRole("textbox", { name: /Sale sizes to sound/ });
    const before = await sizes.inputValue();
    await sizes.fill("1k, nope");
    await sizes.press("Tab");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("“nope” isn’t a valid USD size.");
    await sizes.focus();
    await sizes.press("Escape");
    await expect(sizes).toHaveValue(before);
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  });

  test("Enter in a number commits it and runs with it", async ({ page }) => {
    await mockProviders(page);
    await page.goto(`/analyze/${JUP}`);
    await exposureField(page).fill("25k");
    await exposureField(page).press("Enter");
    await expect(page.locator("#reading-h")).toBeVisible();
    const sent = await page.evaluate(() => window.__ladderRequests[0]);
    expect(sent.exposureUsd).toBe(25_000);
  });
});

test.describe("a run that goes wrong", () => {
  test("a refused start says why in a sentence", async ({ page }) => {
    await mockProviders(page, {
      ladder: [
        {
          status: 429,
          body: JSON.stringify({ ok: false, error: { code: "too_many_runs", message: "Two runs from your network are already going." } }),
        },
      ],
    });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("Too many runs at once");
    await expect(alert).toContainText("Two runs from your network are already going.");
    await expect(runButton(page)).toBeEnabled();
  });

  test("a gateway timeout page is not shown as a parse error", async ({ page }) => {
    await mockProviders(page, { ladder: [{ status: 504, body: "<html>504 Gateway Timeout</html>", contentType: "text/html" }] });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("The quote run couldn’t start");
    await expect(alert).toContainText("The server didn’t answer in time (HTTP 504). Try again in a moment.");
  });

  test("a stream cut short is assembled from the soundings that landed", async ({ page }) => {
    await mockProviders(page, { ladder: [cutRun(3)] });
    let posted: { rawQuotes: unknown[] } | null = null;
    const partial = structuredClone(reading.report) as { capacity: { rows: unknown[] } };
    partial.capacity.rows = partial.capacity.rows.slice(0, 3);
    await page.route("**/api/report", async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true, data: { id: reading.id, report: partial } } });
    });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    await expect(page.getByText(/The quote stream ended before the ladder finished \(3 soundings\)/)).toBeVisible();
    await expect(page.locator("#reading-h")).toHaveText(/sells within/);
    // the soundings table counts the rungs the run never reached
    await expect(page.getByText(/^3 of 8 quotes landed\. 5 never sounded/)).toBeVisible();
    expect(posted!.rawQuotes).toHaveLength(3);
  });

  test("a damaged line in the stream is an interruption, not a SyntaxError", async ({ page }) => {
    const run = recordedRun(20);
    // mints, meta, price and two quotes land; then a line arrives cut in half
    if ("events" in run) run.events.splice(5, 0, { line: '{"type":"row","row":' });
    await mockProviders(page, { ladder: [run, { events: [{ line: "<html>" }] }] });
    let posted: { rawQuotes: unknown[] } | null = null;
    await page.route("**/api/report", async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true, data: { id: reading.id, report: reading.report } } });
    });
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    await expect(page.getByText("The quote stream was interrupted after 2 soundings. The reading reflects partial data.")).toBeVisible();
    await expect(page.locator("#reading-h")).toHaveText(/sells within/);
    expect(posted!.rawQuotes).toHaveLength(2);

    // broken before any quote: nothing to assemble, and it says so
    await runButton(page).click();
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("The quote stream was interrupted");
    await expect(alert).toContainText("It broke off before any quote landed. Run the preflight again.");
    await expect(runButton(page)).toBeEnabled();
  });

  test("a cut stream whose reading can't be assembled says so in words", async ({ page }) => {
    await mockProviders(page, { ladder: [cutRun(2)] });
    await page.route("**/api/report", (route) =>
      route.fulfill({ status: 504, contentType: "text/html", body: "<html>504 Gateway Timeout</html>" }),
    );
    await page.goto(`/analyze/${JUP}`);
    await runButton(page).click();
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("Couldn’t assemble the reading");
    await expect(alert).toContainText("The server didn’t answer in time (HTTP 504). Try again in a moment.");
    // the soundings that did land stay on the page, and nothing speaks of a reading
    await expect(page.getByRole("heading", { name: "Soundings so far" })).toBeVisible();
    await expect(page.getByText("The reading reflects partial data", { exact: false })).toHaveCount(0);
  });
});
