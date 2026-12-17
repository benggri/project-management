import { expect, test } from "@playwright/test";
import { login, mockControl, shot } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

test("01 로그인 페이지가 렌더링된다", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("프로젝트 관리 대시보드")).toBeVisible();
  await expect(page.getByText("GitHub로 로그인")).toBeVisible();
  await shot(page, "01-login-page");
});

test("02 로그인하면 저장소 목록에 acme/app이 보인다", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "저장소" })).toBeVisible();
  await expect(page.getByRole("link", { name: "acme/app" })).toBeVisible();
  await expect(page.getByText("@alice")).toBeVisible();
  await shot(page, "02-repos-after-login");
});

test("03 대시보드에 요약, 추적표, 멤버가 보인다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("heading", { name: "acme/app" })).toBeVisible();
  await expect(page.getByText("REQ 1 → FR 1 / NFR 1 → 승인 1 → Task 2 → 테스트 1/2 통과 → 배포 0")).toBeVisible();

  const row = page.getByRole("row", { name: /^FR-001/ });
  await expect(row).toContainText("✅ 승인");
  await expect(row).toContainText("REQ-001");
  await expect(row).toContainText("1/2");
  await expect(row).toContainText("1/2 ❌");
  await expect(row).toContainText("RELEASE-2026-12-01 (v1.2.0 ✔)");

  const members = page.locator("section", { has: page.getByRole("heading", { name: "멤버" }) });
  await expect(members.getByRole("row", { name: /alice.*manager.*admin.*active/ })).toBeVisible();
  await expect(members.getByRole("row", { name: /carol.*qa.*none.*접근 불가/ })).toBeVisible();
  await expect(members.getByRole("row", { name: /dave.*stakeholder.*read.*역할 지정 필요/ })).toBeVisible();
  await shot(page, "03-dashboard-acme-app");
});

test("04 깨진 front-matter는 경고로 표시된다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const warnings = page.getByRole("alert").filter({ hasText: /경고 \d+건/ });
  await expect(warnings).toContainText("docs/broken-note.md");
  await expect(warnings).toContainText("front-matter 파싱 실패");
  await expect(page.getByRole("row", { name: /^FR-001/ })).toBeVisible();
  await shot(page, "04-dashboard-warnings");
});

test("05 접근 권한이 없는 저장소는 접근 권한 없음을 보여준다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/secret");
  await expect(page.getByText("접근 권한 없음")).toBeVisible();
  await expect(page.getByText("이 저장소에 접근할 권한이 없습니다.")).toBeVisible();
  await shot(page, "05-no-access");
});

test("06 docs가 없는 저장소는 빈 상태를 보여준다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/empty");
  await expect(page.getByText("docs/ 골격이 없습니다")).toBeVisible();
  await shot(page, "06-empty-state");
});

test("07 403 저장소는 접근 거부 안내를 보여준다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/forbidden");
  await expect(page.getByText("접근이 거부되었습니다")).toBeVisible();
  await expect(page.getByText(/OAuth App 승인/)).toBeVisible();
  await shot(page, "07-forbidden");
});

test("08 세션이 만료되면 로그인 페이지로 이동한다", async ({ page }) => {
  await login(page);
  await mockControl("expire");
  await page.goto("/repos");
  await page.waitForURL("**/login?error=expired");
  await expect(page.getByText("로그인이 만료되었습니다. 다시 로그인하세요.")).toBeVisible();
  await shot(page, "08-session-expired");
});

test("09 로그아웃하면 로그인 페이지로 돌아간다", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "로그아웃" }).click();
  await page.waitForURL("**/login");
  await expect(page.getByText("GitHub로 로그인")).toBeVisible();
  await page.goto("/repos");
  await page.waitForURL("**/login");
  await shot(page, "09-logged-out");
});
