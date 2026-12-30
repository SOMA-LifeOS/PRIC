import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e-soma",
  outputDir: "test-results/soma",
  timeout: 60_000,
  workers: 1,
  use: { serviceWorkers: "block", locale: "ko-KR", timezoneId: "Asia/Seoul" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
});
