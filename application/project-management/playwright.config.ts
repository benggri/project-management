import { defineConfig, devices } from "@playwright/test";

const MOCK_PORT = Number(process.env.MOCK_GITHUB_PORT ?? 4010);
const APP_PORT = 3100;
const MOCK_URL = `http://localhost:${MOCK_PORT}`;
const APP_URL = `http://localhost:${APP_PORT}`;

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: APP_URL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/mock-github/server.ts",
      url: `${MOCK_URL}/__mock/health`,
      env: { MOCK_GITHUB_PORT: String(MOCK_PORT) },
      reuseExistingServer: false,
    },
    {
      command: `npm run build && npm run start -- -p ${APP_PORT}`,
      url: `${APP_URL}/login`,
      timeout: 300_000,
      reuseExistingServer: false,
      env: {
        GITHUB_API_URL: MOCK_URL,
        GITHUB_OAUTH_URL: MOCK_URL,
        GITHUB_CLIENT_ID: "e2e-client",
        GITHUB_CLIENT_SECRET: "e2e-secret",
        AUTH_SECRET: "e2e-auth-secret-0123456789-abcdefghijklmnop",
        APP_BASE_URL: APP_URL,
        VCS_PROVIDER: "github",
      },
    },
  ],
});
