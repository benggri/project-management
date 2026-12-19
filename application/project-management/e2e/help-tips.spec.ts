import { expect, login, mockControl, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

for (const key of ["Enter", "Space"]) {
  test(`help tip opens with ${key}, closes with Escape and restores focus`, async ({ page }) => {
    await login(page);
    await page.goto("/repos/acme/app");
    const tip = page.getByRole("button", { name: "진행 단계 설명" });
    await tip.focus();
    await page.keyboard.press(key);
    const popup = page.locator("[data-slot=popover-content]");
    await expect(popup).toContainText("요구사항에서 배포까지");
    await expect(popup.getByRole("link", { name: "자세히 보기" })).toHaveAttribute("href", "/help#screen-dashboard");
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(tip).toBeFocused();
  });
}

test("help tip does not open on hover", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByRole("button", { name: "진행 단계 설명" }).hover();
  await page.waitForTimeout(500);
  await expect(page.locator("[data-slot=popover-content]")).toHaveCount(0);
});
