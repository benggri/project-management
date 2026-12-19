import type { Page } from "@playwright/test";
import { expect, loginAs, mockControl, repoLog, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));

const LIFE = "acme/life";
const TASK_001 = `/repos/${LIFE}/docs/development/epic/EPIC-001-auth/story/STORY-001-login/task/TASK-001-form.md`;
const TEST_002 = `/repos/${LIFE}/docs/test/TEST-002-login-history.md`;

async function loginAsEn(page: Page, who: "alice" | "bob" | "frank") {
  await mockControl("viewer", { login: who });
  await page.goto("/login");
  await page.getByText("Sign in with GitHub").click();
  await page.waitForURL("**/repos");
}

test.describe("english user", () => {
  test.use({ locale: "en-US" });

  test("login and dashboard render in english", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByText("Sign in with GitHub")).toBeVisible();
    await shot(page, "92-i18n-login-en");
    await loginAsEn(page, "alice");
    await page.goto("/repos/acme/app");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("button", { name: "About progress stages" })).toBeVisible();
    await shot(page, "91-i18n-dashboard-en");
  });

  test("switching to Korean persists across reload and navigation", async ({ page, context }) => {
    await loginAsEn(page, "alice");
    await page.goto("/repos/acme/app");
    await page.getByLabel("Language").selectOption({ label: "한국어" });
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    expect((await context.cookies()).find((c) => c.name === "pm-locale")?.value).toBe("ko");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    await page.goto("/repos/acme/app/board");
    await expect(page.locator("html")).toHaveAttribute("lang", "ko");
    await expect(page.getByLabel("언어")).toHaveValue("ko");
  });

  test("english commit message for a task replacement", async ({ page }) => {
    await loginAsEn(page, "bob");
    await page.goto(`${TASK_001}/lifecycle`);
    await page.getByLabel("Title").fill("Login form v2");
    await page.getByRole("button", { name: "Replace", exact: true }).click();
    await expect.poll(async () => (await repoLog(LIFE)).length).toBe(1);
    const [commit] = await repoLog(LIFE);
    expect(commit.message).toMatch(/^pm: TASK-001 → TASK-\d+ Supersede\b/);
  });

  test("english run record appends to a Korean run table", async ({ page }) => {
    await loginAsEn(page, "frank");
    await page.goto(TEST_002);
    const record = page.getByRole("region", { name: "Record result" });
    await record.getByRole("radio", { name: "Fail" }).check();
    await record.getByLabel("Note").fill("Token expired");
    await record.getByRole("button", { name: "Record", exact: true }).click();
    await expect(record.getByText("Recorded the run result (Fail)")).toBeVisible();
    await page.reload();
    const rows = page.getByRole("row", { name: /frank/ });
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: "첫 실행" })).toContainText("통과");
    await expect(rows.filter({ hasText: "Token expired" })).toContainText("실패");
    await shot(page, "99-test-run-mixed");
  });

  test("help page is public and in english", async ({ page }) => {
    await page.goto("/help");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await shot(page, "94-help-en");
  });
});

test("help page is public in korean, shortcut and page help link work", async ({ page }) => {
  await page.goto("/help");
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "93-help-ko");
  await page.locator("nav a[href='#track-request']").click();
  await expect(page).toHaveURL(/\/help#track-request$/);
  await expect(page.locator("#track-request")).toBeInViewport();

  await loginAs(page, "alice");
  await page.goto("/repos/acme/app");
  await page.getByRole("link", { name: /^도움말: / }).click();
  await expect(page).toHaveURL(/\/help#screen-dashboard$/);
});

test("component help tip opens from keyboard Tab navigation", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/app");
  const tip = page.getByRole("button", { name: "진행 단계 설명" });
  for (let i = 0; i < 60 && !(await tip.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(tip).toBeFocused();
  await page.keyboard.press("Enter");
  const popup = page.locator("[data-slot=popover-content]");
  await expect(popup).toBeVisible();
  await shot(page, "95-help-popover");
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(tip).toBeFocused();
});

test("mobile chrome is a single 48px row with a menu sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await loginAs(page, "alice");
  await page.goto("/repos/acme/app");
  const menu = page.getByRole("button", { name: "메뉴" });
  await expect(menu).toBeVisible();
  const box = await page.getByRole("banner").boundingBox();
  expect(box?.height).toBe(48);
  await shot(page, "96-mobile-header");
  await menu.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("dark mode keeps inputs and charts legible", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write/requests/new");
  await page.getByRole("button", { name: "테마 전환" }).click();
  await page.getByRole("menuitemradio", { name: /다크/ }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitemradio", { name: /다크/ })).toHaveCount(0);
  await page.getByLabel("제목").fill("다크 모드 입력");
  await shot(page, "97-dark-input");

  await page.goto("/repos/acme/app");
  const charts = page.locator("#charts");
  await expect(charts.getByRole("img", { name: "요구사항 2건 중 승인 1건" })).toBeVisible();
  await page.addStyleTag({ content: ".sticky { position: static !important; }" });
  await shot(page, "98-charts-encoding", charts);
});
