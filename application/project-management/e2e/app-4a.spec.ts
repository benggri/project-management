import type { Page } from "@playwright/test";
import { expect, loginApp, mockControl, mockState, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

test("app login lists installed repositories", async ({ page }) => {
  await loginApp(page, "alice");
  await expect(page.getByRole("link", { name: "acme/app", exact: true })).toBeVisible();
});

test("installed repositories only", async ({ page }) => {
  await loginApp(page, "alice");
  await expect(page.getByRole("link", { name: "acme/write" })).toBeVisible();
  await expect(page.getByText(/beta\//)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /App 설치 관리/ })).toBeVisible();
  await shot(page, "72-app-repos");
});

test("no installation shows install guide", async ({ page }) => {
  await mockControl("installations", { items: [] });
  await loginApp(page, "alice");
  await expect(page.getByText("GitHub App이 설치된 저장소가 없습니다")).toBeVisible();
  await expect(page.getByText("관리할 저장소에 App을 설치하면 여기에 나타납니다.")).toBeVisible();
  const link = page.getByRole("link", { name: /App 설치하기/ });
  await expect(link).toHaveAttribute("href", /\/github-apps\/pm-e2e\/installations\/new$/);
  await shot(page, "73-app-no-installation");
});

test("short-lived token refreshes without re-login", async ({ page }) => {
  await mockControl("token-lifetime", { seconds: 300 });
  await loginApp(page, "alice");
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("heading", { name: "acme/app" })).toBeVisible();
  await page.goto("/repos");
  await expect(page.getByRole("link", { name: "acme/app", exact: true })).toBeVisible();
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("heading", { name: "acme/app" })).toBeVisible();
  expect(page.url()).not.toContain("/login");
  expect((await mockState()).refreshCount).toBe(1);
});

test("revoked token recovers via 401 fallback", async ({ page }) => {
  await loginApp(page, "alice");
  await mockControl("revoke-user-token");
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("heading", { name: "acme/app" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/repos/acme/app");
  expect((await mockState()).refreshCount).toBe(1);
});

// 로그인과 그 직후 첫 갱신 모두 5분짜리 토큰을 받게 해, 이미 만들어진 세션이 곧 만료되는 상태를 만든다.
async function shortLivedSession(page: Page) {
  await mockControl("token-lifetime", { seconds: 300, count: 2 });
  await loginApp(page, "alice");
  expect((await mockState()).refreshCount).toBe(1);
}

test("refresh failure asks to log in again", async ({ page }) => {
  await shortLivedSession(page);
  await mockControl("refresh-fail", { mode: "auth" });
  await page.goto("/repos/acme/app");
  await page.waitForURL("**/login?error=expired");
  await expect(page.getByText("로그인이 만료되었습니다. 다시 로그인하세요.")).toBeVisible();
  const state = await mockState();
  expect(state.refreshAttempts).toBe(2);
  expect(state.refreshCount).toBe(1);
  await shot(page, "77-app-refresh-failed");
});

test("refresh failure during a server action sends the user to login", async ({ page }) => {
  // 짧은 토큰은 요청마다 갱신을 일으키고, 갱신은 옛 access token을 무효로 만든다. 링크 prefetch(RSC)가 페이지 렌더와
  // 겹치면 렌더 중인 요청이 방금 무효가 된 토큰으로 401을 받아 폼을 열기도 전에 세션이 만료되므로,
  // prefetch는 처음부터 비운 응답으로 대신한다(세션이 지워진 뒤 도착한 prefetch가 콘솔에 남기는 404도 함께 막는다).
  await page.route(
    (url) => url.searchParams.has("_rsc"),
    (route) =>
      route.request().headers()["next-router-prefetch"]
        ? route.fulfill({ status: 204 })
        : route.continue(),
  );
  // 갱신 횟수가 흔들려도 폼 제출 시점에 다시 갱신이 필요하도록 넉넉히 5분짜리 토큰을 준다.
  await mockControl("token-lifetime", { seconds: 300, count: 10 });
  await loginApp(page, "alice");
  // 중단된 /repos 렌더가 서버에서 계속 옛 토큰을 쓰지 않도록 목록이 끝까지 그려진 뒤 이동한다.
  await expect(page.getByRole("link", { name: "acme/app", exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.goto("/repos/new");
  await expect(page.getByRole("combobox", { name: "소유자" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await mockControl("refresh-fail", { mode: "auth" });
  await page.getByRole("combobox", { name: "소유자" }).click();
  await page.getByRole("option", { name: /^alice/ }).click();
  await page.getByLabel("이름").fill("after-expiry");
  await page.getByRole("button", { name: "저장소 만들기" }).click();
  await page.waitForURL("**/login**");
  await expect(page.getByText("GitHub로 로그인")).toBeVisible();
  expect((await mockState()).refreshAttempts).toBeGreaterThanOrEqual(2);
});

test("transient refresh failure keeps session", async ({ page }) => {
  await shortLivedSession(page);
  await mockControl("refresh-fail", { mode: "transient" });
  const before = (await mockState()).refreshAttempts;
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("heading", { name: "acme/app" })).toBeVisible();
  await page.goto("/repos");
  await expect(page.getByRole("link", { name: "acme/app", exact: true })).toBeVisible();
  expect(page.url()).not.toContain("/login");
  expect((await mockState()).refreshAttempts).toBeGreaterThan(before);
});

test("repo without installation shows hint", async ({ page }) => {
  await loginApp(page, "alice");
  await page.goto("/repos/beta/x");
  await expect(page.getByText("GitHub App이 이 저장소에 설치되지 않았을 수 있습니다.")).toBeVisible();
  await expect(page.getByRole("link", { name: /App 설치하기/ })).toBeVisible();
  await shot(page, "74-app-repo-not-installed");
});

test("create owner hint", async ({ page }) => {
  await loginApp(page, "alice");
  await page.goto("/repos/new");
  await page.getByRole("combobox", { name: "소유자" }).click();
  await expect(page.getByRole("option", { name: "acme (admin)" })).toBeVisible();
  await expect(page.getByRole("option", { name: "beta" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText("다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요.")).toBeVisible();
  await shot(page, "75-app-create-owner-hint");

  await mockControl("installations", { items: [] });
  await page.goto("/repos/new");
  await expect(page.getByText("다른 계정·조직에 만들려면 먼저 그곳에 App을 설치하세요.")).toBeVisible();
  await expect(page.getByRole("button", { name: "저장소 만들기" })).toHaveCount(0);
});

test("create in selected installation shows no access", async ({ page }) => {
  await loginApp(page, "alice");
  await page.goto("/repos/new");
  await page.getByRole("combobox", { name: "소유자" }).click();
  await page.getByRole("option", { name: /^alice/ }).click();
  await page.getByLabel("이름").fill("fresh");
  await page.getByRole("button", { name: "저장소 만들기" }).click();
  // 접근 확인이 최대 5초 재시도한다.
  await expect(page.getByText(/GitHub App이 이 저장소에 접근할 수 없습니다/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: /설치 설정 열기/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^저장소/ })).toBeVisible();
  await shot(page, "76-app-create-no-access");
});
