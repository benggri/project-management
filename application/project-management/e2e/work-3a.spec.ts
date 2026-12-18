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
  await expect(page.getByText("manager 역할이 필요합니다")).toBeVisible();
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
