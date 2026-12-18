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
