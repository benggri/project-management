import { expect, loginAs, mockControl, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

test("acme/write dashboard shows stale approval", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write");
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toContainText("마지막 변경 전에 승인됨");
  await expect(page.getByRole("row", { name: /^FR-001/ })).toContainText("승인");
});
