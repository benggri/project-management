import type { Page } from "@playwright/test";
import { expect, loginAs, mainFileStatus, mockControl, pullStateOf, repoLog, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

const REPO = "acme/life";
const BASE = `/repos/${REPO}/docs`;
const STORY = `${BASE}/development/epic/EPIC-001-auth/story/STORY-001-login`;
const TASK_001 = `${STORY}/task/TASK-001-form.md`;
const TASK_002 = `${STORY}/task/TASK-002-logout.md`;
const BUG_001 = `${STORY}/bug/BUG-001-redirect.md`;
const REQ_001 = `${BASE}/requirements/REQ-001-login.md`;
const FR_001 = `${BASE}/requirements/functional/FR-001-login.md`;
const FR_002 = `${BASE}/requirements/functional/FR-002-logout.md`;

async function switchTo(page: Page, login: "alice" | "bob" | "dave" | "erin" | "frank") {
  await mockControl("viewer", { login });
  await page.goto(`/repos/${REPO}`);
}

async function openReview(page: Page, id: string) {
  await page.goto(`/repos/${REPO}/reviews`);
  const re = new RegExp(`(?<![A-Z])${id}`);
  await page.getByRole("row", { name: re }).getByRole("link", { name: re }).click();
  await expect(page.getByRole("heading", { name: re })).toBeVisible();
}

async function prNumber(page: Page) {
  const href = await page.getByRole("link", { name: /PR #\d+|PR ↗/ }).first().getAttribute("href");
  return Number(/\/pull\/(\d+)/.exec(href ?? "")?.[1]);
}

test("bob supersedes a task with a new document", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(`${TASK_001}/lifecycle`);
  await expect(page.getByRole("radio", { name: "새 문서로 대체" })).toBeChecked();
  await page.getByLabel("제목").fill("로그인 폼 v2");
  await expect(page.getByText(/이 문서를 가리키는 문서 \d+건 — 대체 후 링크를 직접 고치세요/)).toHaveCount(0);
  await shot(page, "83-lifecycle-form");
  await page.getByRole("button", { name: "대체하기" }).click();
  await expect(page.getByText(/^TASK-001을\(를\) TASK-\d+\(으\)로 대체했습니다/)).toBeVisible();

  await page.goto(TASK_001);
  await expect(page.getByText("대체됨 → TASK-005 로그인 폼 v2")).toBeVisible();
  await shot(page, "84-lifecycle-detail-superseded");
  await page.getByRole("link", { name: /^TASK-005 로그인 폼 v2$/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TASK-005");
  const replaces = page.locator("div", { has: page.getByRole("heading", { name: "대체한 문서" }) }).last();
  await expect(replaces.getByRole("link", { name: "TASK-001" })).toBeVisible();
  await shot(page, "85-lifecycle-detail-replacement");

  const log = await repoLog(REPO);
  expect(log).toHaveLength(1);
  expect(log[0].message).toMatch(/^pm: TASK-001 → TASK-005 대체\n\n.*task\/TASK-005-v2\.md$/);
  expect(log[0].files).toHaveLength(2);

  await page.goto(`/repos/${REPO}/board`);
  await expect(page.getByText("TASK-005").first()).toBeVisible();
  await expect(page.getByText("TASK-001")).toHaveCount(0);
  await page.goto(`/repos/${REPO}`);
  const work = page.locator("#work");
  await expect(work.getByRole("link", { name: "TASK-005" })).toBeVisible();
  await expect(work.getByRole("link", { name: "TASK-001" })).toHaveCount(0);
  await work.getByRole("checkbox", { name: "대체·폐기 포함" }).click();
  const retiredRow = work.getByRole("row", { name: /TASK-001/ });
  await expect(retiredRow).toContainText("대체됨");
  await expect(retiredRow.locator("div.text-muted-foreground", { hasText: "로그인 폼" })).toHaveCount(1);
  const liveRow = work.getByRole("row", { name: /TASK-005/ });
  await expect(liveRow.locator("div.text-muted-foreground")).toHaveCount(0);
  await shot(page, "86-lifecycle-work-retired");
});

test("existing-document candidates exclude other types, retired and cyclic documents", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(`${TASK_002}/lifecycle`);
  await page.getByRole("radio", { name: "기존 문서로 대체" }).check();
  const options = await page.locator("#lifecycle-target option").allTextContents();
  expect(options).toEqual(["선택하세요", "TASK-001 로그인 폼"]);
  await expect(page.getByRole("button", { name: "대체하기" })).toBeDisabled();

  // 검토 유형은 대기 중인 대체가 순환 후보를 만든다: FR-002 → FR-001이 대기 중이면 FR-001은 FR-002를 고를 수 없다
  await page.goto(`${FR_002}/lifecycle`);
  await page.getByRole("radio", { name: "기존 문서로 대체" }).check();
  await page.locator("#lifecycle-target").selectOption({ label: "FR-001 로그인" });
  await page.getByRole("button", { name: "대체 요청" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await page.goto(`${FR_001}/lifecycle`);
  await page.getByRole("radio", { name: "기존 문서로 대체" }).check();
  await expect(page.locator("#lifecycle-target option")).toHaveText(["선택하세요"]);
  await expect(page.getByText("고를 수 있는 같은 유형 문서가 없습니다")).toBeVisible();
  await expect(page.getByRole("button", { name: "대체 요청" })).toBeDisabled();
});

test("task pointing at a superseded FR gets a warning", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(`${FR_002}/lifecycle`);
  await page.getByRole("radio", { name: "기존 문서로 대체" }).check();
  await page.locator("#lifecycle-target").selectOption({ label: "FR-001 로그인" });
  await expect(page.getByText("owner가 승인하면 반영됩니다")).toBeVisible();
  await page.getByRole("button", { name: "대체 요청" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await switchTo(page, "alice");
  await openReview(page, "FR-002");
  await page.getByRole("button", { name: "대체 승인" }).click();
  await expect(page.getByText("병합됨")).toBeVisible();
  await page.goto(`/repos/${REPO}`);
  await expect(page.getByText("대체된 문서를 가리킴: FR-002 → FR-001")).toBeVisible();
  await shot(page, "87-lifecycle-warning");
});

test("manager's FR supersede shows in review list and merges into the trace", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(`${FR_001}/lifecycle`);
  await page.getByLabel("제목").fill("로그인 v2");
  await page.getByRole("button", { name: "대체 요청" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await page.goto(`/repos/${REPO}/reviews`);
  const rows = page.getByRole("row", { name: /대체 검토 중/ });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("FR-003");
  await shot(page, "88-lifecycle-review");
  await switchTo(page, "alice");
  await openReview(page, "FR-003");
  await expect(page.getByText("이 변경이 병합되면 FR-001이(가) FR-003(으)로 대체됩니다")).toBeVisible();
  await page.getByRole("button", { name: "대체 승인", exact: true }).click();
  await expect(page.getByText("병합됨")).toBeVisible();

  await page.goto(`/repos/${REPO}`);
  const trace = page.locator("#trace");
  // 열: 요구사항·유형·승인·상위 REQ·작업·테스트. 옛 FR-001에 걸린 TASK-001이 새 FR에 잡힌다
  const fr3 = trace.getByRole("row", { name: /FR-003/ });
  await expect(fr3.getByRole("cell").nth(4)).toContainText("0/1");
  await expect(trace.getByRole("row", { name: /FR-002/ }).getByRole("cell").nth(4)).toContainText("0/1");
  await expect(trace.getByRole("row", { name: /FR-001/ })).toHaveCount(0);
  await expect(trace.getByRole("row", { name: /FR-002/ })).toBeVisible();
});

test("client cannot start; owner's REQ supersede can be rejected", async ({ page }) => {
  await loginAs(page, "erin");
  await page.goto(REQ_001);
  await expect(page.getByRole("link", { name: "대체·폐기" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "대체·폐기" })).toBeDisabled();
  await expect(page.getByText("저장소 쓰기 권한이 없습니다").first()).toBeVisible();

  await switchTo(page, "alice");
  await page.goto(`${REQ_001}/lifecycle`);
  await page.getByLabel("제목").fill("로그인 요구 v2");
  await page.getByRole("button", { name: "대체 요청" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  const pr = await prNumber(page);
  await page.getByRole("button", { name: "반려…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "의견" }).fill("대체하지 않습니다");
  await dialog.getByRole("button", { name: "반려", exact: true }).click();
  await expect(page.getByText("닫힘", { exact: true })).toBeVisible();
  expect((await pullStateOf(REPO, pr)).state).toBe("closed");
  expect((await pullStateOf(REPO, pr)).merged_at).toBeNull();
  await page.goto(REQ_001);
  await expect(page.getByText(/^대체됨/)).toHaveCount(0);
  expect(await repoLog(REPO)).toHaveLength(0);
  expect(await mainFileStatus(REPO, "docs/requirements/REQ-002-v2.md")).toBe(404);
  await page.goto(`/repos/${REPO}`);
  await expect(page.getByText("REQ-002")).toHaveCount(0);
});

test("owner closes a lifecycle change request and unlocks the old FR", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(`${FR_001}/lifecycle`);
  await page.getByRole("button", { name: "대체 요청" }).click();
  await page.waitForURL(/\/reviews\/\d+$/);
  await page.goto(`${FR_001}/lifecycle`);
  await expect(page.getByRole("radio", { name: "새 문서로 대체" })).toHaveCount(0);
  await expect(page.getByText(/^다른 변경 요청\(PR #\d+\)에서 수정 중인 문서입니다$/)).toBeVisible();

  await switchTo(page, "alice");
  await openReview(page, "FR-003");
  const pr = await prNumber(page);
  await page.getByRole("button", { name: "변경 요청 닫기" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.locator('button[type="submit"]');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox", { name: "의견" }).fill("지금은 필요 없습니다");
  await confirm.click();
  await expect(page.getByText("닫힘", { exact: true })).toBeVisible();
  expect((await pullStateOf(REPO, pr)).state).toBe("closed");
  await switchTo(page, "bob");
  await page.goto(`${FR_001}/lifecycle`);
  await expect(page.getByRole("radio", { name: "새 문서로 대체" })).toBeVisible();
});

test("qa retires a bug and restores it", async ({ page }) => {
  await loginAs(page, "frank");
  await page.goto(`${BUG_001}/lifecycle`);
  await page.getByRole("radio", { name: "폐기" }).check();
  await page.getByLabel("이유(선택)").fill("재현되지 않음");
  await page.getByRole("button", { name: "폐기하기" }).click();
  await expect(page.getByText("BUG-001을(를) 폐기했습니다")).toBeVisible();
  await page.goto(BUG_001);
  await expect(page.getByText("폐기됨", { exact: true }).first()).toBeVisible();
  await shot(page, "89-lifecycle-retired-bug");
  await page.getByRole("link", { name: "되살리기" }).click();
  await expect(page.getByText("폐기된 문서입니다")).toBeVisible();
  await expect(page.getByText("대체 문서는 그대로 남습니다")).toHaveCount(0);
  await page.getByRole("button", { name: "되살리기" }).click();
  await expect(page.getByText("BUG-001을(를) 되살렸습니다")).toBeVisible();
  await page.goto(BUG_001);
  await expect(page.getByText("폐기됨", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "대체·폐기" })).toBeVisible();
  const log = await repoLog(REPO);
  expect(log.map((c) => c.message)).toEqual(["pm: BUG-001 폐기\n\n재현되지 않음", "pm: BUG-001 되살리기"]);
});

test("protected branch routes the supersede through a direct PR", async ({ page }) => {
  await mockControl("protect-branch", { repo: REPO });
  await loginAs(page, "bob");
  await page.goto(`${TASK_001}/lifecycle`);
  await page.getByRole("button", { name: "대체하기" }).click();
  await expect(page.getByRole("status")).toContainText("브랜치 보호로 PR 경유 중");
  await page.goto(TASK_001);
  const pending = page.getByText(/^대체 반영 대기 \(PR #\d+\)/);
  await expect(pending).toBeVisible();
  const pr = Number(/PR #(\d+)/.exec((await pending.textContent()) ?? "")?.[1]);
  expect((await pullStateOf(REPO, pr)).labels.map((l) => l.name)).toContain("pm:direct");
  await shot(page, "90-lifecycle-protected");
  expect(await repoLog(REPO)).toHaveLength(0);
});

test("a concurrent change stops the supersede without committing", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(`${TASK_001}/lifecycle`);
  await page.getByRole("radio", { name: "기존 문서로 대체" }).check();
  await page.locator("#lifecycle-target").selectOption({ label: "TASK-002 로그아웃 API" });
  await mockControl("conflict-next-commit", { repo: REPO });
  await page.getByRole("button", { name: "대체하기" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "다른 사람이 먼저 바꿨습니다. 새로 고친 뒤 다시 시도하세요",
  );
  // "concurrent edit"은 mock의 conflict-next-commit 제어가 만든 커밋이다. 앱 커밋(pm:)은 없어야 한다
  expect((await repoLog(REPO)).map((c) => c.message)).toEqual(["concurrent edit"]);
});

test("developer and client cannot supersede", async ({ page }) => {
  await loginAs(page, "dave");
  await page.goto(TASK_001);
  await expect(page.getByRole("button", { name: "대체·폐기" })).toBeDisabled();
  await expect(page.getByText("manager 역할이 필요합니다").first()).toBeVisible();
  await switchTo(page, "erin");
  await page.goto(TASK_001);
  await expect(page.getByRole("link", { name: "대체·폐기" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "대체·폐기" })).toBeDisabled();
  await expect(page.getByText("저장소 쓰기 권한이 없습니다").first()).toBeVisible();
});
