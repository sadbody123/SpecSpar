import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_FRONTEND_PORT || 4175);
const host = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  reporter: "list",
  use: {
    baseURL: host,
    trace: "on-first-retry",
    viewport: { width: 1180, height: 760 },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.E2E_BROWSER_CHANNEL || undefined,
      },
    },
  ],
});
