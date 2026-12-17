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
  await expect(page.getByText(/REQ-002 문서를 수락하고 병합했습니다/)).toBeVisible();
  await page.goto("/repos/acme/write");
  await expect(reqCard(page)).toContainText("2");
  const unsplit = page.locator("#unsplit");
  await expect(unsplit.getByRole("heading", { name: "분리 대기 REQ" })).toBeVisible();
  await expect(unsplit).toContainText("REQ-002");
  await expect(unsplit).toContainText("manager 역할이 필요합니다");
  await switchTo(page, "bob");
  await page.goto("/repos/acme/write");
  await page.locator("#unsplit").getByRole("link", { name: "FR/NFR 분리" }).click();
  await page.waitForURL("**/requirements/REQ-002/split");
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
  await mockControl("conflict-next-commit", { repo: "acme/write" });
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.");
  await expect(page.getByRole("textbox", { name: "본문" })).toHaveValue("내가 고친 본문");
  await expect(page.getByRole("button", { name: "다시 불러오기" })).toBeVisible();
  await shot(page, "29-edit-conflict");
  expect(new URL(page.url()).pathname).toBe(url);
});

async function splitAsManager(page: Page) {
  await switchTo(page, "bob");
  await page.goto("/repos/acme/write/requirements/REQ-001/split");
  await expect(page.getByRole("heading", { name: /REQ-001 FR\/NFR 분리/ })).toBeVisible();
  await page.getByRole("textbox", { name: "제목" }).fill("카카오 로그인 확장");
  await page.getByRole("textbox", { name: "본문" }).fill("카카오 계정으로 로그인한다.");
  await page.getByRole("button", { name: "항목 추가" }).click();
  await page.getByRole("combobox", { name: "항목 2 유형" }).click();
  await page.getByRole("option", { name: "NFR" }).click();
  await page.getByRole("textbox", { name: "제목" }).nth(1).fill("응답 시간 단축");
  await page.getByRole("textbox", { name: "본문" }).nth(1).fill("로그인 응답은 1초 이내여야 한다.");
}

async function openReview(page: Page, id: string) {
  await page.goto("/repos/acme/write/reviews");
  const re = new RegExp(`(?<![A-Z])${id}`);
  await page.getByRole("row", { name: re }).getByRole("link", { name: re }).click();
  await expect(page.getByRole("heading", { name: re })).toBeVisible();
}

async function splitAll(page: Page) {
  await splitAsManager(page);
  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByRole("list", { name: "분리 결과" }).getByRole("status")).toHaveCount(2);
}

test("manager splits accepted request into FR and NFR", async ({ page }) => {
  await splitAsManager(page);
  await expect(page.getByRole("button", { name: "삭제" })).toHaveCount(2);
  await shot(page, "30-split-form");
  await page.getByRole("button", { name: "PR 만들기" }).click();
  const results = page.getByRole("list", { name: "분리 결과" });
  await expect(results.getByRole("status")).toHaveCount(2);
  await expect(results).toContainText("FR-002");
  await expect(results).toContainText("NFR-002");
  await expect(results.getByRole("link", { name: "PR ↗" })).toHaveCount(2);
  await shot(page, "31-split-result");
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^FR-002/ })).toContainText("검토 중");
  await expect(page.getByRole("row", { name: /^NFR-002/ })).toContainText("검토 중");
});

test("split is disabled for non-managers and single row cannot be deleted", async ({ page }) => {
  await switchTo(page, "alice");
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^FR-001/ }).getByRole("link", { name: "FR/NFR 분리" })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /^FR-001/ })).toContainText("manager 역할이 필요합니다");
  await page.goto("/repos/acme/write/requirements/REQ-001/split");
  await expect(page.getByText("manager 역할이 필요합니다")).toBeVisible();
  await expect(page.getByRole("button", { name: "PR 만들기" })).toBeDisabled();
  await switchTo(page, "bob");
  await page.goto("/repos/acme/write");
  await page.getByRole("row", { name: /^FR-001/ }).getByRole("link", { name: "FR/NFR 분리" }).click();
  await page.waitForURL("**/requirements/REQ-001/split");
  await expect(page.getByRole("button", { name: "삭제" })).toBeDisabled();
});

test("owner approves FR", async ({ page }) => {
  await splitAll(page);
  await switchTo(page, "alice");
  await openReview(page, "FR-002");
  await page.getByRole("button", { name: "승인", exact: true }).click();
  await expect(page.getByText("병합됨")).toBeVisible();
  const res = await fetch(`http://localhost:${process.env.MOCK_GITHUB_PORT ?? 4010}/repos/acme/write/contents/docs/requirements/functional/FR-002.md?ref=main`, {
    headers: { Authorization: "Bearer mock-access-token" },
  });
  expect(res.ok).toBe(true);
  const merged = Buffer.from(((await res.json()) as { content: string }).content, "base64").toString("utf8");
  expect(merged).toContain("x-pm-status: approved");
  expect(merged).toContain("verified:");
  expect(merged).toContain("by: human:alice");
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^FR-002/ })).toContainText("승인");
  await expect(page.getByRole("row", { name: /^FR-002/ })).not.toContainText("검토 중");
});

test("owner requests changes on NFR", async ({ page }) => {
  await splitAll(page);
  await switchTo(page, "alice");
  await openReview(page, "NFR-002");
  await page.getByRole("button", { name: "반려…" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "의견" }).fill("기준을 더 구체적으로 적어 주세요");
  await page.getByRole("dialog").getByRole("button", { name: "반려", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("article").getByText("수정 요청").first()).toBeVisible();
  await expect(page.getByText("병합됨")).toHaveCount(0);
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^NFR-002/ })).toContainText("수정 요청");
});

test("manager edits changes-requested NFR back to in-review", async ({ page }) => {
  await splitAll(page);
  await switchTo(page, "alice");
  await openReview(page, "NFR-002");
  await page.getByRole("button", { name: "반려…" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "의견" }).fill("기준을 더 구체적으로 적어 주세요");
  await page.getByRole("dialog").getByRole("button", { name: "반려", exact: true }).click();
  await expect(page.locator("article").getByText("수정 요청").first()).toBeVisible();
  await switchTo(page, "bob");
  await openReview(page, "NFR-002");
  await page.getByRole("button", { name: "수정" }).click();
  await page.getByRole("textbox", { name: "본문" }).fill("로그인 응답은 95퍼센타일 1초 이내여야 한다.");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.locator("article").getByText("검토 중")).toBeVisible();
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^NFR-002/ })).toContainText("검토 중");
});

test("approve on protected branch shows pending merge", async ({ page }) => {
  await mockControl("protect-merge", { repo: "acme/write" });
  await splitAll(page);
  await switchTo(page, "alice");
  await openReview(page, "FR-002");
  await page.getByRole("button", { name: "승인", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "승인했지만 브랜치 보호 때문에 병합하지 못했습니다. GitHub에서 병합하세요.",
  );
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^FR-002/ })).toContainText("승인됨 · 병합 대기");
  await expect(page.getByRole("row", { name: /^NFR-002/ })).toContainText("검토 중");
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toContainText("마지막 변경 전에 승인됨");
  await shot(page, "32-dashboard-review-states");
});
