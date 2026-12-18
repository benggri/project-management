import type { Page } from "@playwright/test";
import { expect, loginApp, mockControl, mockState, shot, test, type MockViewer } from "./helpers";

const REPO = "acme/app-proxy";
const NOTICE = "저장소 쓰기 권한이 없어 GitHub App이 대신 PR을 만듭니다. 작성자로 회원님이 기록됩니다.";
const TOKEN_FAIL = "대리 작성용 토큰을 받지 못했습니다. 관리자에게 GitHub App 설치를 확인해 달라고 요청하세요";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

async function switchTo(page: Page, viewer: MockViewer) {
  await page.context().clearCookies();
  await loginApp(page, viewer);
}

async function submitRequest(page: Page, title: string) {
  await page.goto(`/repos/${REPO}/requests/new`);
  await page.getByRole("textbox", { name: "제목" }).fill(title);
  await page.getByRole("textbox", { name: "본문" }).fill("앱 대리 작성 본문");
}

async function createAs(page: Page, viewer: MockViewer, title: string) {
  await switchTo(page, viewer);
  await submitRequest(page, title);
  await page.getByRole("button", { name: "요청 등록" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  return new URL(page.url()).pathname;
}

async function editBody(page: Page, body: string) {
  await page.getByRole("button", { name: "수정", exact: true }).click();
  await page.getByRole("textbox", { name: "본문" }).fill(body);
  await page.getByRole("button", { name: "저장" }).click();
}

test("read client creates REQ through the app", async ({ page }) => {
  await switchTo(page, "grace");
  await submitRequest(page, "대리 작성 요청");
  await expect(page.getByText(NOTICE)).toBeVisible();
  await shot(page, "78-app-proxy-request-form");
  await page.getByRole("button", { name: "요청 등록" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await expect(page.getByRole("heading", { name: /REQ-001 대리 작성 요청/ })).toBeVisible();
  await expect(page.getByText("작성 grace")).toBeVisible();
  await expect(page.getByText("grace이(가) GitHub App으로 대신 만든 변경 요청입니다")).toBeVisible();
  await shot(page, "79-app-proxy-review");

  const state = await mockState();
  expect(state.pulls).toEqual([expect.objectContaining({ repo: REPO, user: "pm-e2e[bot]" })]);
  expect(state.commits.length).toBeGreaterThanOrEqual(2);
  for (const commit of state.commits) {
    expect(commit.author).toBe("pm-e2e[bot]");
    expect(commit.message).toContain("\n\nCo-authored-by: grace <");
  }
  expect(state.lastInstallationTokenRequest).toEqual({
    repositories: ["app-proxy"],
    permissions: { contents: "write", pull_requests: "write", issues: "write", metadata: "read" },
  });
});

test("read client edits own REQ under review", async ({ page }) => {
  await createAs(page, "grace", "수정할 요청");
  await expect(page.locator("article").getByText(NOTICE)).toBeVisible();
  const before = (await mockState()).commits.length;
  await editBody(page, "검토 중에 고친 본문");
  await expect(page.locator("article:visible").getByText("검토 중에 고친 본문")).toBeVisible();
  await expect.poll(async () => (await mockState()).commits.length).toBe(before + 1);
  const state = await mockState();
  expect(state.commits.at(-1)).toEqual(
    expect.objectContaining({ author: "pm-e2e[bot]", message: expect.stringContaining("Co-authored-by: grace <") }),
  );
});

test("owner merges, read client edits merged REQ", async ({ page }) => {
  await createAs(page, "grace", "병합 후 수정");
  const url = new URL(page.url()).pathname;
  await switchTo(page, "alice");
  await page.goto(url);
  await page.getByRole("button", { name: "수락" }).click();
  await expect(page.getByText("병합됨")).toBeVisible();

  await switchTo(page, "grace");
  await page.goto(url);
  await expect(page.locator("article").getByText(NOTICE)).toBeVisible();
  await editBody(page, "병합 뒤 고친 본문");
  await page.waitForURL((u) => /\/reviews\/\d+$/.test(u.pathname) && u.pathname !== url);
  const article = page.locator("article:visible");
  await expect(article.getByText("grace이(가) GitHub App으로 대신 만든 변경 요청입니다")).toBeVisible();
  await expect(article.getByText("병합 뒤 고친 본문")).toBeVisible();
  await shot(page, "80-app-proxy-edit-merged");
});

test("installation token failure creates nothing", async ({ page }) => {
  await switchTo(page, "grace");
  await page.goto(`/repos/${REPO}/reviews`);
  await expect(page.getByText("검토 중인 문서가 없습니다")).toBeVisible();
  const before = (await mockState()).repos[REPO];
  await mockControl("installation-token-fail");
  await submitRequest(page, "토큰 실패 요청");
  await page.getByRole("button", { name: "요청 등록" }).click();
  await expect(page.getByText(TOKEN_FAIL)).toBeVisible();
  await shot(page, "81-app-proxy-token-fail");
  const after = await mockState();
  expect(after.pulls).toEqual([]);
  expect(after.repos[REPO]).toEqual(before);
  expect(after.commits).toEqual([]);
  await page.goto(`/repos/${REPO}/reviews`);
  await expect(page.getByText("검토 중인 문서가 없습니다")).toBeVisible();
});

test("read client cannot edit others' REQ", async ({ page }) => {
  await createAs(page, "carol", "남의 요청");
  const url = new URL(page.url()).pathname;
  await switchTo(page, "grace");
  await page.goto(url);
  await expect(page.getByRole("heading", { name: /REQ-001 남의 요청/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "수정", exact: true })).toBeDisabled();
  await expect(page.getByText("본인이 작성한 요청만 수정할 수 있습니다")).toBeVisible();
  await shot(page, "82-app-proxy-not-author");
});

test("read developer still lacks write", async ({ page }) => {
  await switchTo(page, "erin");
  await page.goto(`/repos/${REPO}`);
  await expect(page.locator('span[aria-disabled="true"]', { hasText: "새 요청" })).toBeVisible();
  await expect(page.getByText("저장소 쓰기 권한이 없습니다").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "새 요청" })).toHaveCount(0);
});
