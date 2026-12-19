import path from "node:path";
import { test as base, expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

const MOCK_URL = `http://localhost:${process.env.MOCK_GITHUB_PORT ?? 4010}`;
const SHOT_DIR = path.resolve(__dirname, "../../../docs/e2e-test");

export async function login(page: Page) {
  await page.goto("/login");
  await page.getByText("GitHub로 로그인").click();
  await page.waitForURL("**/repos");
}

export async function shot(page: Page, name: string, locator?: Locator) {
  const file = path.join(SHOT_DIR, `${name}.png`);
  // 차트 카드가 마운트되기 전의 자리 표시(Skeleton)가 찍히지 않게 한다.
  await page.locator("[data-slot=skeleton]").first().waitFor({ state: "detached", timeout: 3000 }).catch(() => undefined);
  if (locator) await locator.screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: true });
}

// 모든 테스트에서 콘솔 error/하이드레이션 경고가 없어야 한다. 허용 목록 없음.
export const test = base.extend<{ consoleGuard: void }>({
  consoleGuard: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on("console", (msg) => {
        const text = msg.text();
        if (msg.type() === "error" || /hydrat/i.test(text)) problems.push(`[${msg.type()}] ${text}`);
      });
      page.on("pageerror", (err) => problems.push(`[pageerror] ${err.message}`));
      await use();
      expect(problems, "console errors / hydration warnings").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export type MockViewer = "alice" | "bob" | "carol" | "dave" | "erin" | "frank" | "grace";

export async function mockControl(
  action: "token-lifetime" | "revoke-user-token" | "refresh-fail" | "installations" | "installation-token-fail" | "expire" | "reset" | "commits-fail" | "viewer" | "conflict-next-commit" | "protect-merge" | "protect-branch" | "set-field" | "seed-change-request" | "seed-tag",
  body?: unknown,
) {
  const res = await fetch(`${MOCK_URL}/__mock/${action}`, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`mock ${action} failed: ${res.status}`);
  return res.json() as Promise<unknown>;
}

export async function seedChangeRequest(input: {
  repo: string;
  label: string;
  author: string;
  title: string;
  files: Record<string, string>;
}): Promise<{ id: number }> {
  return (await mockControl("seed-change-request", input)) as { id: number };
}

export async function loginAs(page: Page, loginName: MockViewer) {
  await mockControl("viewer", { login: loginName });
  await login(page);
}

// App 모드 인스턴스(baseURL)에서도 흐름이 같아 loginAs를 그대로 쓴다.
export const loginApp = loginAs;

export async function mockState() {
  const res = await fetch(`${MOCK_URL}/__mock/state`);
  return (await res.json()) as {
    refreshCount: number;
    refreshAttempts: number;
    lastInstallationTokenRequest: { repositories: string[]; permissions: Record<string, string> } | null;
    commits: { repo: string; message: string; author: string }[];
    repos: Record<string, { branches: string[]; issues: number[] }>;
    pulls: { repo: string; number: number; user: string }[];
  };
}

export async function repoLog(repo: string) {
  const res = await fetch(`${MOCK_URL}/__mock/repo-log?repo=${encodeURIComponent(repo)}`);
  return (await res.json()) as { message: string; files: string[] }[];
}

export async function mainFileStatus(repo: string, filePath: string) {
  const res = await fetch(`${MOCK_URL}/repos/${repo}/contents/${filePath}?ref=main`, {
    headers: { Authorization: "Bearer mock-access-token" },
  });
  return res.status;
}

export async function pullStateOf(repo: string, number: number) {
  const res = await fetch(`${MOCK_URL}/repos/${repo}/pulls/${number}`, {
    headers: { Authorization: "Bearer mock-access-token" },
  });
  return (await res.json()) as { state: string; merged_at: string | null; labels: { name: string }[] };
}
