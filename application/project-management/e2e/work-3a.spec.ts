import type { Locator, Page } from "@playwright/test";
import { expect, loginAs, mockControl, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

const BASE = "/repos/acme/work/docs";
const TASK_001 = `${BASE}/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-001-login-button.md`;
const TASK_005 = `${BASE}/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-005-session.md`;
const FR_001 = `${BASE}/requirements/functional/FR-001-kakao-login.md`;

test("task detail shows hierarchy, front-matter and links", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto(TASK_001);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TASK-001");
  const path = page.getByRole("navigation", { name: "계층 경로" });
  await expect(path.getByRole("link", { name: "EPIC-001" })).toBeVisible();
  await expect(path.getByRole("link", { name: "STORY-001" })).toBeVisible();
  await expect(path).toContainText("EPIC-001 인증");
  await expect(path).not.toContainText("TASK-001 TASK-001");
  await expect(page.getByRole("row", { name: /x-note/ })).toContainText("디자인 확정");
  const outgoing = page.locator("div", { has: page.getByRole("heading", { name: "이 문서가 가리키는 문서" }) }).last();
  await expect(outgoing.getByRole("link", { name: "FR-001" })).toBeVisible();
  await expect(outgoing.getByRole("link", { name: "TEST-001" })).toBeVisible();
  await shot(page, "46-doc-detail-task");
});

test("FR detail shows backlinks", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto(FR_001);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("FR-001");
  await expect(page.getByRole("heading", { level: 2, name: "카카오 로그인", exact: true })).toBeVisible();
  const incoming = page.locator("div", { has: page.getByRole("heading", { name: "이 문서를 가리키는 문서" }) }).last();
  for (const id of ["EPIC-001", "STORY-001", "TASK-001", "TEST-001", "RELEASE-2026-12-01"]) {
    await expect(incoming.getByRole("link", { name: id })).toBeVisible();
  }
  await shot(page, "47-doc-detail-fr");
});

test("TASK-005 detail shows format warning", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto(TASK_005);
  await expect(page.getByRole("heading", { name: "형식 경고" })).toBeVisible();
  await expect(page.getByText('알 수 없는 status "blocked" (type: task)')).toBeVisible();
});

test("unknown path shows not found", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto(`${BASE}/nope/none.md`);
  await expect(page.getByText("문서를 찾을 수 없습니다")).toBeVisible();
});

test("dashboard work table links to detail", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/work");
  await page.locator("#work").getByRole("link", { name: "TASK-002" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TASK-002");
});

const BREAKDOWN = "/repos/acme/work/requirements/FR-001/breakdown";

test("bob breaks down FR-001 into new story with task and ops", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(FR_001);
  await page.getByRole("link", { name: "분해" }).click();
  await page.waitForURL("**/requirements/FR-001/breakdown");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("분해: FR-001");

  await page.getByRole("combobox", { name: "Epic 선택" }).selectOption({ label: "EPIC-001 인증" });
  await page.getByRole("radio", { name: "Story 새로" }).check();
  await page.getByRole("textbox", { name: "Story 제목" }).fill("네이버 준비");

  await page.getByRole("button", { name: "작업 추가" }).click();
  await page.getByRole("textbox", { name: "작업 1 제목" }).fill("토큰 갱신");
  await page.getByRole("combobox", { name: "작업 1 레이어" }).selectOption({ label: "BE" });
  await page.getByRole("combobox", { name: "작업 1 담당자" }).selectOption({ label: "dave" });
  await page.getByRole("combobox", { name: "작업 1 레이어" }).selectOption({ label: "FE" });
  await expect(page.getByRole("combobox", { name: "작업 1 담당자" })).toHaveValue("dave");
  await page.getByRole("combobox", { name: "작업 1 레이어" }).selectOption({ label: "DB" });
  await expect(page.getByRole("combobox", { name: "작업 1 담당자" }).locator("option")).toHaveText(["담당자 없음"]);
  await page.getByRole("combobox", { name: "작업 1 레이어" }).selectOption({ label: "BE" });
  await page.getByRole("combobox", { name: "작업 1 담당자" }).selectOption({ label: "dave" });

  await page.getByRole("button", { name: "작업 추가" }).click();
  await page.getByRole("combobox", { name: "작업 2 유형" }).selectOption({ label: "OPS" });
  await expect(page.getByRole("combobox", { name: "작업 2 레이어" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "작업 2 제목" }).fill("개발자 센터 등록");
  await page.getByRole("combobox", { name: "작업 2 담당자" }).selectOption({ label: "bob" });

  await page.getByRole("combobox", { name: "요구사항 추가" }).selectOption({ label: "NFR-001 응답 시간" });
  await expect(page.getByRole("button", { name: "FR-001 제거", exact: true })).toHaveCount(0);
  await shot(page, "48-breakdown-form");

  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText("문서 3건을 만들었습니다")).toBeVisible();
  const result = page.getByRole("status");
  for (const id of ["STORY-002", "TASK-006", "OPS-002"]) await expect(result.getByRole("link", { name: id })).toBeVisible();
  await shot(page, "49-breakdown-result");

  await result.getByRole("link", { name: "TASK-006" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TASK-006");
  await expect(page.getByRole("navigation", { name: "계층 경로" })).toHaveText(/EPIC-001 인증\s*▸\s*STORY-002 네이버 준비\s*▸/);
  await expect(page.getByRole("row", { name: /x-pm-assignee/ })).toContainText("dave");
  const reqs = page.getByRole("row", { name: /x-pm-requirements/ });
  await expect(reqs).toContainText("FR-001");
  await expect(reqs).toContainText("NFR-001");
});

test("breakdown disabled for in-review FR and non-manager", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto("/repos/acme/work");
  const row = page.locator("#trace").getByRole("row", { name: /FR-002/ });
  await expect(row).toContainText("승인된 요구사항에서만 분해할 수 있습니다");
  const disabled = row.getByRole("link", { name: "분해" });
  await expect(disabled).toHaveAttribute("aria-disabled", "true");
  await expect(disabled).not.toHaveAttribute("href");
  await disabled.focus();
  await expect(disabled).toBeFocused();
  await expect(page.locator("#trace").getByRole("row", { name: /(?<![A-Z])FR-001/ }).getByRole("link", { name: "분해" })).toBeVisible();

  await mockControl("viewer", { login: "dave" });
  await page.goto("/repos/acme/work");
  await expect(page.locator("#trace").getByRole("row", { name: /(?<![A-Z])FR-001/ })).toContainText("manager 역할이 필요합니다");
  await page.goto(FR_001);
  await expect(page.getByRole("button", { name: "분해" })).toBeDisabled();
  // 대체·폐기 버튼의 사유도 같은 문구라 둘 이상 보인다
  await expect(page.getByText("manager 역할이 필요합니다").first()).toBeVisible();
});

test("breakdown validation keeps input", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(BREAKDOWN);
  await page.getByRole("button", { name: "작업 추가" }).click();
  await page.getByRole("textbox", { name: "작업 1 제목" }).fill("남아야 하는 제목");
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "작업은 Story" })).toContainText("작업은 Story가 있어야 합니다");
  await expect(page.getByRole("textbox", { name: "작업 1 제목" })).toHaveValue("남아야 하는 제목");
});

test("breakdown action stays visible for a long-titled FR", async ({ page }) => {
  await mockControl("set-field", {
    repo: "acme/work",
    path: "docs/requirements/functional/FR-001-kakao-login.md",
    field: "title",
    value: "카카오 계정으로 간편하게 로그인하고 로그인 상태를 유지하며 토큰이 만료되면 자동으로 갱신하는 아주 긴 제목의 요구사항",
  });
  await loginAs(page, "bob");
  await page.goto("/repos/acme/work");
  const row = page.locator("#trace").getByRole("row", { name: /(?<![A-Z])FR-001/ });
  const link = row.getByRole("link", { name: "분해" });
  await expect(link).toBeVisible();
  const title = await row.getByRole("link", { name: "FR-001" }).locator("xpath=..").boundingBox();
  const box = await link.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(title!.x + title!.width - 1);
  expect(box!.width).toBeGreaterThan(0);
});

test("read-only viewer sees no breakdown action", async ({ page }) => {
  await loginAs(page, "erin");
  await page.goto("/repos/acme/work");
  await expect(page.locator("#trace").getByRole("row").nth(1)).toBeVisible();
  await expect(page.locator("#trace").getByText("분해", { exact: true })).toHaveCount(0);
  await page.goto(FR_001);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("FR-001");
  await expect(page.getByText("분해", { exact: true })).toHaveCount(0);
});

const BOARD = "/repos/acme/work/board";
const TASK_DIR = "docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/task";

const cardName = (id: string) => new RegExp(`^${id} .+, .+, 담당 `);
const card = (page: Page, id: string) => page.getByRole("button", { name: cardName(id) });
const column = (page: Page, label: string) => page.getByRole("list", { name: new RegExp(`^${label} \\d+건$`) });
const center = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function startDrag(page: Page, id: string, to: string) {
  const from = await center(card(page, id));
  const target = await center(column(page, to));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 12, from.y + 12, { steps: 3 });
  await page.mouse.move(target.x, target.y, { steps: 12 });
}

async function drag(page: Page, id: string, to: string) {
  await startDrag(page, id, to);
  await page.mouse.up();
}

async function openBoard(page: Page, who: Parameters<typeof loginAs>[1]) {
  await loginAs(page, who);
  await page.goto("/repos/acme/work");
  await page.getByRole("navigation", { name: "저장소 메뉴" }).getByRole("link", { name: "작업 보드" }).click();
  await page.waitForURL("**/board");
  await expect(page.getByRole("heading", { level: 1, name: "작업 보드" })).toBeVisible();
}

test("developer moves own task to testing and saves", async ({ page }) => {
  await openBoard(page, "dave");
  await expect(page.getByRole("combobox", { name: "담당자" })).toHaveValue("me");
  await expect(card(page, "TASK-004")).toHaveCount(0);
  await drag(page, "TASK-001", "진행 중");
  await expect(page.getByText("변경 대기 1건")).toBeVisible();
  await expect(column(page, "진행 중").getByText("저장 전")).toBeVisible();
  await shot(page, "50-board-developer");
  await drag(page, "TASK-002", "테스트 중");
  await expect(page.getByText("변경 대기 2건")).toBeVisible();
  await shot(page, "51-board-pending");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("status").filter({ hasText: "저장소에 반영했습니다" })).toBeVisible();
  await expect(page.getByText("변경 대기 0건")).toBeVisible();
  await expect(column(page, "테스트 중").getByRole("button", { name: cardName("TASK-002") })).toBeVisible();
  await page.goto(TASK_001);
  await expect(page.getByRole("row", { name: /x-pm-status/ })).toContainText("in-progress");
});

test("developer cannot drop on done", async ({ page }) => {
  await openBoard(page, "dave");
  await startDrag(page, "TASK-003", "완료");
  await expect(page.getByText("완료(done) 전환은 qa만 할 수 있습니다")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText("변경 대기 0건")).toBeVisible();
  await expect(column(page, "테스트 중").getByRole("button", { name: cardName("TASK-003") })).toBeVisible();
});

test("unassigned task is not movable by developer", async ({ page }) => {
  await openBoard(page, "dave");
  await page.getByRole("combobox", { name: "담당자" }).selectOption({ label: "전체" });
  await expect(card(page, "TASK-004")).toBeVisible();
  await page.getByRole("button", { name: "TASK-004 메뉴" }).click();
  await page.getByRole("menuitem", { name: "상태 바꾸기" }).click();
  const item = page.getByRole("menuitem", { name: /^진행 중/ });
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await expect(item).toContainText("담당자가 없는 항목은 manager만 바꿀 수 있습니다");
});

test("keyboard moves card and cancel discards", async ({ page }) => {
  await openBoard(page, "dave");
  await card(page, "TASK-001").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("TASK-001 → 진행 중. 저장 전입니다.")).toBeAttached();
  await expect(page.getByText("변경 대기 1건")).toBeVisible();
  await expect(column(page, "진행 중").getByRole("button", { name: cardName("TASK-001") })).toBeFocused();
  await page.getByRole("button", { name: "취소" }).click();
  await expect(page.getByText("변경 대기 0건")).toBeVisible();
  await expect(column(page, "할 일").getByRole("button", { name: cardName("TASK-001") })).toBeVisible();
});

test("keyboard explains why a move is refused", async ({ page }) => {
  await openBoard(page, "dave");
  await card(page, "TASK-003").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("TASK-003: 완료(done) 전환은 qa만 할 수 있습니다")).toBeAttached();
  await expect(page.getByText("변경 대기 0건")).toBeVisible();
});

test("qa finishes testing task", async ({ page }) => {
  await openBoard(page, "frank");
  await drag(page, "TASK-003", "완료");
  await expect(page.getByText("변경 대기 1건")).toBeVisible();
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("status").filter({ hasText: "저장소에 반영했습니다" })).toBeVisible();
  await expect(column(page, "완료").getByRole("button", { name: cardName("TASK-003") })).toBeVisible();
  await shot(page, "52-board-qa");
});

test("manager reassigns and moves unassigned task", async ({ page }) => {
  await openBoard(page, "bob");
  await page.getByRole("button", { name: "TASK-004 메뉴" }).click();
  await page.getByRole("menuitem", { name: "담당자 바꾸기" }).click();
  await page.getByRole("menuitem", { name: "dave" }).click();
  await page.getByRole("button", { name: "TASK-004 메뉴" }).click();
  await page.getByRole("menuitem", { name: "상태 바꾸기" }).click();
  await page.getByRole("menuitem", { name: /^진행 중/ }).click();
  await expect(page.getByText("변경 대기 1건")).toBeVisible();
  await expect(card(page, "TASK-004")).toHaveAccessibleName(/진행 중, 담당 dave/);

  await page.getByRole("combobox", { name: "유형", exact: true }).selectOption({ label: "OPS" });
  await page.getByRole("combobox", { name: "담당자" }).selectOption({ label: "전체" });
  await drag(page, "OPS-001", "완료");
  await expect(page.getByText("변경 대기 2건")).toBeVisible();
  await shot(page, "53-board-assign");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("status").filter({ hasText: "저장소에 반영했습니다" })).toBeVisible();
  await expect(column(page, "완료").getByRole("button", { name: cardName("OPS-001") })).toBeVisible();

  await page.goto(`${BASE}/development/epic/EPIC-001-auth/story/STORY-001-kakao/task/TASK-004-logout.md`);
  await expect(page.getByRole("row", { name: /x-pm-assignee/ })).toContainText("dave");
  await expect(page.getByRole("row", { name: /x-pm-status/ })).toContainText("in-progress");
});

test("protected branch saves go to one direct PR", async ({ page }) => {
  await mockControl("protect-branch", { repo: "acme/work" });
  await openBoard(page, "dave");
  await drag(page, "TASK-001", "진행 중");
  await page.getByRole("button", { name: "저장" }).click();
  const status = page.getByRole("status").filter({ hasText: "브랜치 보호로 PR 경유 중" });
  await expect(status).toBeVisible();
  await expect(status.getByRole("link", { name: /PR/ })).toBeVisible();
  await expect(card(page, "TASK-001").locator("xpath=ancestor::*[@role='listitem']").getByRole("link", { name: /변경 검토 중/ })).toBeVisible();

  await page.goto("/repos/acme/work");
  await expect(page.getByRole("status").filter({ hasText: "병합 대기 1건" })).toBeVisible();

  await page.goto(BOARD);
  await drag(page, "TASK-002", "테스트 중");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("status").filter({ hasText: /브랜치 보호로 PR #\d+에 이어서 반영했습니다/ })).toBeVisible();
  await shot(page, "54-board-protected");
  await page.goto("/repos/acme/work");
  await expect(page.getByRole("status").filter({ hasText: "병합 대기 1건" })).toBeVisible();
});

test("conflict drops only the moved card", async ({ page }) => {
  await openBoard(page, "dave");
  await drag(page, "TASK-001", "진행 중");
  await drag(page, "TASK-002", "테스트 중");
  await expect(page.getByText("변경 대기 2건")).toBeVisible();
  await mockControl("set-field", {
    repo: "acme/work",
    path: `${TASK_DIR}/TASK-002-oauth-api.md`,
    field: "x-pm-status",
    value: "review",
  });
  await page.getByRole("button", { name: "저장" }).click();
  const notice = page.getByRole("status").filter({ hasText: "다른 사람이 먼저 바꿨습니다: TASK-002 진행 중 → 리뷰" });
  await expect(notice).toBeVisible();
  await expect(page.getByText("변경 대기 1건")).toBeVisible();
  await expect(notice.getByText("TASK-002")).toHaveCount(1);
  await expect(column(page, "리뷰").getByRole("button", { name: cardName("TASK-002") })).toBeVisible();
  await shot(page, "55-board-conflict");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("status").filter({ hasText: "저장소에 반영했습니다" })).toBeVisible();
  await expect(page.getByText("변경 대기 0건")).toBeVisible();
});

test("read-only viewer sees reason", async ({ page }) => {
  await openBoard(page, "erin");
  await expect(page.locator("form").getByText("저장소 쓰기 권한이 없습니다")).toBeVisible();
  await expect(page.getByRole("button", { name: "저장" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "TASK-001 메뉴" })).toHaveCount(0);
  await shot(page, "56-board-readonly");
});

test("unknown status column", async ({ page }) => {
  await openBoard(page, "bob");
  await expect(column(page, "상태 없음").getByRole("button", { name: cardName("TASK-005") })).toBeVisible();
});

test("filters changed back to back are all kept and OPS drops the layer", async ({ page }) => {
  await openBoard(page, "bob");
  await page.getByRole("combobox", { name: "레이어" }).selectOption({ label: "BE" });
  await page.getByRole("combobox", { name: "담당자" }).selectOption({ label: "dave" });
  await expect(page).toHaveURL(/layer=backend/);
  await expect(page).toHaveURL(/assignee=dave/);
  await page.getByRole("combobox", { name: "유형", exact: true }).selectOption({ label: "OPS" });
  await expect(page).toHaveURL(/type=ops-task/);
  await expect(page).not.toHaveURL(/layer=/);
  await expect(page.getByRole("combobox", { name: "레이어" })).toBeDisabled();
});

test("cancel clears an earlier conflict message", async ({ page }) => {
  await openBoard(page, "dave");
  await drag(page, "TASK-001", "진행 중");
  await drag(page, "TASK-002", "테스트 중");
  await mockControl("set-field", {
    repo: "acme/work",
    path: `${TASK_DIR}/TASK-002-oauth-api.md`,
    field: "x-pm-status",
    value: "review",
  });
  await page.getByRole("button", { name: "저장" }).click();
  const notice = page.getByRole("status").filter({ hasText: "다른 사람이 먼저 바꿨습니다" });
  await expect(notice).toBeVisible();
  await expect(page.getByText("변경 대기 1건")).toBeVisible();
  await page.getByRole("button", { name: "취소" }).click();
  await expect(page.getByText("변경 대기 0건")).toBeVisible();
  await expect(notice).toHaveCount(0);
});
