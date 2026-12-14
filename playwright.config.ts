import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  timeout: 45000,
  use: {
    browserName: process.env.DWR_FIREFOX ? "firefox" : "chromium",
    launchOptions: {
      executablePath: process.env.DWR_FIREFOX
        ? undefined
        : process.env.CHROMIUM_PATH,
    },
    baseURL: "http://localhost:4173/dota-wrapped/",
    reducedMotion: "reduce",
  },
  webServer: {
    command: "bun run preview --port 4173 --strictPort",
    url: "http://localhost:4173/dota-wrapped/",
    reuseExistingServer: true,
  },
});
