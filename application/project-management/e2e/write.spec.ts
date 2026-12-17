import type { Page } from "@playwright/test";
import { expect, loginAs, mockControl, shot, test, type MockViewer } from "./helpers";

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
  await expect(page.locator("article").getByText("검토 중")).toBeVisible();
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
  const submit = page.getByRole("button", { name: "요청 등록" });
  await expect(submit).toBeDisabled();
  const reasonId = await submit.getAttribute("aria-describedby");
  await expect(page.locator(`[id="${reasonId}"]`)).toHaveText("저장소 쓰기 권한이 없습니다");
  await shot(page, "25-request-disabled");
});

test("failed submit keeps typed input", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto("/repos/acme/write/requests/new");
  await page.getByLabel("제목").fill("실패해도 남는 제목");
  await page.getByLabel("본문").fill("입력한 본문");
  await page.getByRole("checkbox", { name: "대리 작성" }).check();
  await page.getByLabel("요청자").fill(" ");
  await page.getByRole("button", { name: "요청 등록" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("요청자를 입력하세요");
  await expect(page.getByLabel("제목")).toHaveValue("실패해도 남는 제목");
  await expect(page.getByLabel("본문")).toHaveValue("입력한 본문");
  await expect(page.getByLabel("요청자")).toHaveValue(" ");
});

async function createReq(page: Page, as: MockViewer, title: string, body = "본문 내용") {
  await page.context().clearCookies();
  await loginAs(page, as);
  await page.goto("/repos/acme/write/requests/new");
  await page.getByRole("textbox", { name: "제목" }).fill(title);
  await page.getByRole("textbox", { name: "본문" }).fill(body);
  await page.getByRole("button", { name: "요청 등록" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  return new URL(page.url()).pathname;
}

async function switchTo(page: Page, viewer: MockViewer) {
  await page.context().clearCookies();
  await loginAs(page, viewer);
}

const reqCard = (page: Page) => page.getByRole("listitem").filter({ hasText: "상위 요구" });

test("review list shows open requests", async ({ page }) => {
  await switchTo(page, "alice");
  await page.goto("/repos/acme/write/reviews");
  await expect(page.getByText("검토 중인 문서가 없습니다")).toBeVisible();
  const url = await createReq(page, "carol", "목록 요청");
  await switchTo(page, "alice");
  await page.goto("/repos/acme/write/reviews");
  const row = page.getByRole("row", { name: /REQ-002/ });
  await expect(row).toContainText("목록 요청");
  await expect(row).toContainText("검토 중");
  await expect(row).toContainText("carol");
  await shot(page, "26-reviews-list");
  await row.getByRole("link", { name: /REQ-002/ }).click();
  await page.waitForURL(`**${url}`);
});

test("owner accepts request", async ({ page }) => {
  const url = await createReq(page, "carol", "수락할 요청");
  await switchTo(page, "alice");
  await page.goto(url);
  await expect(page.getByRole("button", { name: "수락" })).toBeEnabled();
  await shot(page, "27-review-detail");
  await page.getByRole("button", { name: "수락" }).click();
  await expect(page.getByText("병합됨")).toBeVisible();
  await expect(page.getByRole("link", { name: "대시보드" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "수락" })).toHaveCount(0);
  await page.goto("/repos/acme/write");
  await expect(reqCard(page)).toContainText("2");
});

test("owner rejects request with comment", async ({ page }) => {
  const url = await createReq(page, "carol", "반려할 요청");
  await switchTo(page, "alice");
  await page.goto(url);
  await page.getByRole("button", { name: "반려…" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "반려", exact: true });
  await expect(confirm).toBeDisabled();
  await shot(page, "28-reject-dialog");
  await dialog.getByRole("textbox", { name: "의견" }).fill("범위를 벗어납니다");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText("병합됨")).toBeVisible();
  await page.goto("/repos/acme/write");
  await expect(reqCard(page)).toContainText("1");
});

test("client cannot decide", async ({ page }) => {
  const url = await createReq(page, "carol", "권한 확인 요청");
  await page.goto(url);
  await expect(page.getByText("owner 역할이 필요합니다")).toBeVisible();
  await expect(page.getByRole("button", { name: "수락" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "반려…" })).toBeDisabled();
});

test("comment appears in thread", async ({ page }) => {
  const url = await createReq(page, "carol", "의견 요청");
  await switchTo(page, "bob");
  await page.goto(url);
  await page.getByRole("textbox", { name: "의견" }).fill("자세한 범위를 알려주세요");
  await page.getByRole("button", { name: "의견 남기기" }).click();
  await expect(page.getByRole("list", { name: "의견 목록" })).toContainText("자세한 범위를 알려주세요");
  await expect(page.getByRole("textbox", { name: "의견" })).toHaveValue("");
});

test("edit conflict keeps typed body", async ({ page }) => {
  const url = await createReq(page, "carol", "수정할 요청", "원래 본문");
  await page.getByRole("button", { name: "수정" }).click();
  await page.getByRole("textbox", { name: "본문" }).fill("내가 고친 본문");
  await mockControl("conflict-next-commit");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.");
  await expect(page.getByRole("textbox", { name: "본문" })).toHaveValue("내가 고친 본문");
  await expect(page.getByRole("button", { name: "다시 불러오기" })).toBeVisible();
  await shot(page, "29-edit-conflict");
  expect(new URL(page.url()).pathname).toBe(url);
});
