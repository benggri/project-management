import { expect, loginAs, mockControl, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

test("acme/write dashboard shows stale approval", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toContainText("마지막 변경 전에 승인됨");
  await expect(page.getByRole("row", { name: /^FR-001/ })).toContainText("승인");
});

test("client registers request and sees it in review", async ({ page }) => {
  await loginAs(page, "carol");
  await page.goto("/repos/acme/write/requests/new");
  await expect(page.getByRole("heading", { name: "새 요청" })).toBeVisible();
  await page.getByLabel("제목").fill("소셜 로그인 확장");
  await page.getByLabel("본문").fill("구글·카카오 로그인을 지원한다.");
  await shot(page, "24-request-new");
  await page.getByRole("button", { name: "요청 등록" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await expect(page.getByRole("heading", { name: /REQ-002 소셜 로그인 확장/ })).toBeVisible();
  await expect(page.getByText("검토 중").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "PR ↗" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Issue ↗" })).toBeVisible();
  await page.goto("/repos/acme/write");
  await expect(page.getByText("검토 중 1")).toBeVisible();
});

test("manager proxy registration records requester", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto("/repos/acme/write/requests/new");
  await page.getByLabel("제목").fill("대리 등록 요청");
  await page.getByRole("checkbox", { name: "대리 작성" }).check();
  await page.getByLabel("요청자").fill("영업팀 김OO");
  await page.getByRole("button", { name: "요청 등록" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await expect(page.getByText("요청자 영업팀 김OO")).toBeVisible();
});

test("read-only user sees disabled reason", async ({ page }) => {
  await loginAs(page, "dave");
  await page.goto("/repos/acme/write/requests/new");
  await expect(page.getByText("저장소 쓰기 권한이 없습니다").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "요청 등록" })).toBeDisabled();
  await shot(page, "25-request-disabled");
});
