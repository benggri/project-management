import { generateKeyPairSync } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const MOCK_PORT = Number(process.env.MOCK_GITHUB_PORT ?? 4010);
const APP_PORT = 3100;
const MOCK_URL = `http://localhost:${MOCK_PORT}`;
const APP_URL = `http://localhost:${APP_PORT}`;
const APP_MODE_PORT = 3101;
const APP_MODE_URL = `http://localhost:${APP_MODE_PORT}`;
const appKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const appPrivateKey = appKeys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const appPublicKey = appKeys.publicKey.export({ type: "spki", format: "pem" }).toString();

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { trace: "retain-on-failure" },
  projects: [
    {
      name: "oauth",
      testIgnore: /app-.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], locale: "ko-KR", baseURL: APP_URL },
    },
    {
      name: "app",
      testMatch: /app-.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], locale: "ko-KR", baseURL: APP_MODE_URL },
    },
  ],
  webServer: [
    {
      command: "node e2e/mock-github/server.ts",
      url: `${MOCK_URL}/__mock/health`,
      env: { MOCK_GITHUB_PORT: String(MOCK_PORT), MOCK_APP_PUBLIC_KEY: appPublicKey },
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
    {
      // 첫 번째 서버가 빌드한 .next를 다른 포트에서 App 모드 env로 실행한다(webServer는 순서대로 시작).
      command: `npm run start -- -p ${APP_MODE_PORT}`,
      url: `${APP_MODE_URL}/login`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        GITHUB_API_URL: MOCK_URL,
        GITHUB_OAUTH_URL: MOCK_URL,
        GITHUB_CLIENT_ID: "e2e-app-client",
        GITHUB_CLIENT_SECRET: "e2e-secret",
        GITHUB_APP_ID: "4242",
        GITHUB_APP_SLUG: "pm-e2e",
        GITHUB_APP_PRIVATE_KEY: appPrivateKey,
        AUTH_SECRET: "e2e-auth-secret-0123456789-abcdefghijklmnop",
        APP_BASE_URL: APP_MODE_URL,
        VCS_PROVIDER: "github",
      },
    },
  ],
});
