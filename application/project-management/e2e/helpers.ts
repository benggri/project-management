import path from "node:path";
import type { Page } from "@playwright/test";

const MOCK_URL = "http://localhost:4010";
const SHOT_DIR = path.resolve(__dirname, "../../../docs/e2e-test");

export async function login(page: Page) {
  await page.goto("/login");
  await page.getByText("GitHub로 로그인").click();
  await page.waitForURL("**/repos");
}

export async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: true });
}

export async function mockControl(action: "expire" | "reset") {
  const res = await fetch(`${MOCK_URL}/__mock/${action}`, { method: "POST" });
  if (!res.ok) throw new Error(`mock ${action} failed: ${res.status}`);
}
