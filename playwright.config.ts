import { defineConfig, devices } from "@playwright/test";

const PORT = 3418;
const baseURL = `http://127.0.0.1:${PORT}`;

/** Browser scenarios against the production build and a throwaway local database. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: { baseURL, locale: "en-US", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx tsx e2e/seed.ts && npx next build && npx next start --hostname 127.0.0.1 --port ${PORT}`,
    url: baseURL,
    timeout: 240_000,
    reuseExistingServer: false,
    // Set here, these win over .env.local: never the real database, never real sign-in.
    env: {
      DATABASE_URL: ".data/e2e",
      GITHUB_CLIENT_ID: "",
      GITHUB_CLIENT_SECRET: "",
      RESUME_KEY: "",
    },
  },
});
