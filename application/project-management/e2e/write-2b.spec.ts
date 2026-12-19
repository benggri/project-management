import { expect, loginAs, mockControl, seedChangeRequest, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

const REQ_PATH = "docs/requirements/REQ-001-social-login.md";
const REQ_STATUS_CHANGED = [
  "---",
  "type: requirement",
  "title: 소셜 로그인",
  "x-pm-status: rejected",
  "---",
  "# 소셜 로그인",
  "",
  "카카오로 로그인하고 싶습니다.",
  "",
].join("\n");
const MEMBERS_CHANGED = [
  "---",
  "type: members",
  "x-pm-members:",
  "  - login: alice",
  "    roles: [owner]",
  "  - login: bob",
  "    roles: [manager]",
  "  - login: carol",
  "    roles: [client]",
  "  - login: dave",
  "    roles: [developer, qa]",
  "---",
  "# 멤버",
  "",
].join("\n");

test("skeleton init on blank repo", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/blank");
  await expect(page.getByRole("heading", { name: "docs/ 골격이 없습니다" })).toBeVisible();
  const button = page.getByRole("button", { name: "골격 초기화 PR 만들기" });
  await expect(button).toBeEnabled();
  await shot(page, "33-skeleton-offer");
  await button.click();
  const pending = page.getByRole("link", { name: /^골격 초기화 PR #\d+ 대기 중 ↗$/ });
  await expect(pending).toBeVisible();
  await expect(button).toHaveCount(0);
  await shot(page, "34-skeleton-pending");
  await page.reload();
  await expect(pending).toBeVisible();
  await expect(page.getByRole("button", { name: "골격 초기화 PR 만들기" })).toHaveCount(0);
});

test("read user sees disabled skeleton button", async ({ page }) => {
  await loginAs(page, "dave");
  await page.goto("/repos/acme/blank");
  const button = page.getByRole("button", { name: "골격 초기화 PR 만들기" });
  await expect(button).toBeDisabled();
  await expect(page.getByText("저장소 쓰기 권한이 없습니다")).toBeVisible();
  const reasonId = await button.getAttribute("aria-describedby");
  await expect(page.locator(`[id="${reasonId}"]`)).toHaveText("저장소 쓰기 권한이 없습니다");
  await shot(page, "35-skeleton-disabled-read");
});

test("no-commit repo disables skeleton", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/empty");
  const button = page.getByRole("button", { name: "골격 초기화 PR 만들기" });
  await expect(button).toBeDisabled();
  await expect(page.getByText("첫 커밋이 없는 저장소입니다. GitHub에서 README를 추가한 뒤 다시 시도하세요")).toBeVisible();
  await shot(page, "36-skeleton-disabled-empty");
});

test("direct banner from seeded PR", async ({ page }) => {
  await loginAs(page, "carol");
  await page.goto("/repos/acme/write");
  const reviewsLink = page.getByRole("link", { name: /^검토 중/ });
  const before = await reviewsLink.textContent();
  await expect(page.getByText(/브랜치 보호로 PR 경유 중/)).toHaveCount(0);
  const { id } = await seedChangeRequest({
    repo: "acme/write",
    label: "pm:direct",
    author: "bob",
    title: "상태 변경",
    files: { [REQ_PATH]: REQ_STATUS_CHANGED },
  });
  await page.goto("/repos/acme/write");
  await expect(page.getByText("브랜치 보호로 PR 경유 중 — 병합 대기 1건")).toBeVisible();
  await expect(page.getByRole("link", { name: `#${id} 상태 변경 ↗` })).toBeVisible();
  await expect(reviewsLink).toHaveText(before ?? "");
  await shot(page, "37-direct-banner");
});

test("members section shows edit entry and pending PR", async ({ page }) => {
  const { id } = await seedChangeRequest({
    repo: "acme/write",
    label: "pm:members",
    author: "bob",
    title: "역할 변경",
    files: { "docs/members.md": MEMBERS_CHANGED },
  });
  const pending = `역할 변경 PR #${id} 대기 중(작성자 bob) ↗`;

  await loginAs(page, "alice");
  await page.goto("/repos/acme/write");
  const members = page.locator("#members");
  await expect(members.getByRole("link", { name: "역할 편집" })).toBeVisible();
  await expect(members.getByRole("link", { name: pending })).toBeVisible();
  await shot(page, "38-members-entry", members);

  await mockControl("viewer", { login: "carol" });
  await page.goto("/repos/acme/write");
  const carolButton = page.locator("#members").getByRole("button", { name: "역할 편집" });
  await expect(carolButton).toBeDisabled();
  await expect(page.locator("#members").getByText("다음 역할 중 하나가 필요합니다: owner, manager")).toBeVisible();

  await mockControl("viewer", { login: "dave" });
  await page.goto("/repos/acme/write");
  const daveButton = page.locator("#members").getByRole("button", { name: "역할 편집" });
  await expect(daveButton).toBeDisabled();
  await expect(page.locator("#members").getByText("저장소 쓰기 권한이 없습니다")).toBeVisible();
  await expect(page.locator("#members").getByRole("link", { name: pending })).toBeVisible();
});

test("create repository for own account", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos");
  await page.getByRole("link", { name: "새 저장소" }).click();
  await expect(page).toHaveURL(/\/repos\/new$/);
  await expect(page.getByRole("heading", { name: "새 저장소" })).toBeVisible();
  await shot(page, "39-repo-new");
  await page.getByLabel("이름").fill("my-project");
  await page.getByRole("textbox", { name: "설명" }).fill("테스트");
  await page.getByRole("button", { name: "저장소 만들기" }).click();
  await expect(page).toHaveURL(/\/repos\/alice\/my-project$/);
  const members = page.locator("#members");
  await expect(members.getByRole("row", { name: /alice.*owner/ })).toBeVisible();
  await expect(page.getByText("저장소는 만들었지만 골격을 넣지 못했습니다")).toHaveCount(0);
  await shot(page, "40-repo-created");
  await page.goto("/repos");
  await expect(page.getByRole("link", { name: /alice\/my-project/ })).toBeVisible();
});

test("duplicate name keeps input", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/new");
  await page.getByRole("combobox", { name: "소유자" }).click();
  await page.getByRole("option", { name: "acme (admin)" }).click();
  await page.getByLabel("이름").fill("write");
  await page.getByRole("button", { name: "저장소 만들기" }).click();
  await expect(page.getByText("같은 이름의 저장소가 있습니다")).toBeVisible();
  await expect(page.getByLabel("이름")).toHaveValue("write");
  await expect(page.getByRole("combobox", { name: "소유자" })).toContainText("acme (admin)");
  await shot(page, "41-repo-duplicate");
});

test("org forbids creation", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/new");
  await page.getByRole("combobox", { name: "소유자" }).click();
  await page.getByRole("option", { name: "beta" }).click();
  await expect(page.getByText("조직 설정에 따라 생성이 거부될 수 있음")).toBeVisible();
  await page.getByLabel("이름").fill("x");
  await page.getByRole("button", { name: "저장소 만들기" }).click();
  await expect(page.getByText("이 조직에 저장소를 만들 권한이 없습니다")).toBeVisible();
  await shot(page, "42-repo-org-forbidden");
});

test("invalid repository name", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/new");
  await page.getByLabel("이름").fill("한글");
  await page.getByRole("button", { name: "저장소 만들기" }).click();
  await expect(page.getByText("이름은 영문·숫자·-·_·. 으로 100자 이하여야 합니다")).toBeVisible();
  await expect(page.getByLabel("이름")).toHaveValue("한글");
});

const MOCK_URL = `http://localhost:${process.env.MOCK_GITHUB_PORT ?? 4010}`;

async function prFile(branchOrRef: string): Promise<string> {
  const res = await fetch(`${MOCK_URL}/repos/acme/write/contents/docs/members.md?ref=${encodeURIComponent(branchOrRef)}`, {
    headers: { Authorization: "Bearer mock-access-token" },
  });
  expect(res.ok).toBe(true);
  return Buffer.from(((await res.json()) as { content: string }).content, "base64").toString("utf8");
}

async function prBranch(id: string): Promise<string> {
  const res = await fetch(`${MOCK_URL}/repos/acme/write/pulls/${id}`, {
    headers: { Authorization: "Bearer mock-access-token" },
  });
  expect(res.ok).toBe(true);
  return ((await res.json()) as { head: { ref: string } }).head.ref;
}

test("owner edits roles and opens members PR", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write");
  await page.locator("#members").getByRole("link", { name: "역할 편집" }).click();
  await page.waitForURL("**/members/edit");
  await expect(page.getByRole("heading", { level: 1, name: "역할 편집" })).toBeVisible();
  await expect(page.getByRole("button", { name: "PR 만들기" })).toBeDisabled();
  await expect(page.getByText("변경 사항이 없습니다")).toBeVisible();
  await shot(page, "43-members-edit");

  await page.getByRole("checkbox", { name: "carol의 business-unit 역할" }).click();
  await page.getByRole("checkbox", { name: "dave의 qa 역할" }).click();
  await page.getByRole("checkbox", { name: "dave의 frontend 레이어" }).click();
  await page.getByRole("button", { name: "bob 삭제" }).click();
  await expect(page.getByRole("button", { name: "bob 되돌리기" })).toBeVisible();

  await page.getByRole("combobox", { name: "명단에 없는 협업자 추가" }).click();
  await page.getByRole("option", { name: "erin" }).click();
  await page.getByRole("button", { name: "추가", exact: true }).click();
  await page.getByRole("checkbox", { name: "erin의 stakeholder 역할" }).click();

  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByText("역할 변경 PR을 만들었습니다")).toBeVisible();
  const prLink = page.getByRole("link", { name: "PR ↗" });
  await expect(prLink).toBeVisible();
  await shot(page, "44-members-result");

  const prId = /(\d+)$/.exec((await prLink.getAttribute("href")) ?? "")![1];
  const merged = await prFile(await prBranch(prId));
  expect(merged).toContain("# 역할 목록");
  expect(merged).toContain("x-note: 창업자");
  expect(merged).toContain("# 멤버");
  expect(merged).not.toContain("login: bob");
  expect(merged).toContain("login: erin");
  expect(merged).toContain("frontend");
});

test("continues open members PR", async ({ page }) => {
  const { id } = await seedChangeRequest({
    repo: "acme/write",
    label: "pm:members",
    author: "bob",
    title: "역할 변경",
    files: { "docs/members.md": MEMBERS_CHANGED },
  });
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write/members/edit");
  await expect(page.getByText(`열린 PR #${id}(작성자 bob)에 이어서 커밋합니다`)).toBeVisible();
  await page.getByRole("checkbox", { name: "carol의 business-unit 역할" }).click();
  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByText(`열린 PR #${id}에 커밋했습니다`)).toBeVisible();
  await shot(page, "45-members-continue");

  await page.goto("/repos/acme/write");
  const pending = page.locator("#members").getByRole("link", { name: /역할 변경 PR #\d+ 대기 중/ });
  await expect(pending).toHaveCount(1);
  await expect(pending).toContainText(`#${id} `);
});

test("last owner cannot be removed", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write/members/edit");
  const owner = page.getByRole("checkbox", { name: "alice의 owner 역할" });
  await expect(owner).toBeChecked();
  await owner.click();
  await expect(owner).not.toBeChecked();
  await page.getByRole("checkbox", { name: "alice의 manager 역할" }).click();
  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByText("owner가 한 명 이상 있어야 합니다")).toBeVisible();
  await expect(owner).not.toBeChecked();
});

test("deleting the last owner row is rejected", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write/members/edit");
  await page.getByRole("button", { name: "alice 삭제" }).click();
  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByText("owner가 한 명 이상 있어야 합니다")).toBeVisible();
  await expect(page.getByRole("button", { name: "alice 되돌리기" })).toBeVisible();
});

test("conflict keeps grid state", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write/members/edit");
  const qa = page.getByRole("checkbox", { name: "dave의 qa 역할" });
  await qa.click();
  await seedChangeRequest({
    repo: "acme/write",
    label: "pm:members",
    author: "bob",
    title: "역할 변경",
    files: { "docs/members.md": MEMBERS_CHANGED },
  });
  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByText("다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.")).toBeVisible();
  await expect(page.getByRole("button", { name: "다시 불러오기" })).toBeVisible();
  await expect(qa).toBeChecked();

  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByText("다른 사람이 먼저 수정했습니다")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "PR 만들기" })).toBeDisabled();
  await expect(page.getByText("변경 사항이 없습니다")).toBeVisible();
  await expect(qa).toBeChecked(); // 시드한 PR 쪽 dave가 qa를 가진다
  const carol = page.getByRole("checkbox", { name: "carol의 business-unit 역할" });
  await expect(carol).not.toBeChecked();
  await carol.click();
  await page.getByRole("button", { name: "PR 만들기" }).click();
  await expect(page.getByText(/열린 PR #\d+에 커밋했습니다/)).toBeVisible();
});

test("client cannot open editor", async ({ page }) => {
  await loginAs(page, "carol");
  await page.goto("/repos/acme/write/members/edit");
  await expect(page.getByRole("main").getByText("다음 역할 중 하나가 필요합니다: owner, manager")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test("role checkbox toggles with the keyboard", async ({ page }) => {
  await loginAs(page, "alice");
  await page.goto("/repos/acme/write/members/edit");
  const qa = page.getByRole("checkbox", { name: "dave의 qa 역할" });
  await qa.focus();
  await page.keyboard.press("Space");
  await expect(qa).toBeChecked();
  await page.keyboard.press("Space");
  await expect(qa).not.toBeChecked();
});
