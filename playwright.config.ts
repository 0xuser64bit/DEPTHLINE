import { defineConfig, devices } from "@playwright/test";

/**
 * Browser suite: the critical journeys and their failure states, against a
 * production build with every provider answered from a recorded reading
 * (see e2e/support.ts). Point E2E_BASE_URL at a running server to skip the
 * build, e.g. `E2E_BASE_URL=http://localhost:3111 pnpm e2e` against `pnpm dev`.
 */
const PORT = 3333;
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    // the run bar and the chart animate; tests read their settled state
    reducedMotion: "reduce",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm build && pnpm start --port ${PORT}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
      },
});
