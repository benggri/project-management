import { expect, loginAs, mockControl, seedChangeRequest, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

const BASE = "/repos/acme/work/docs/requirements";
const NFR_001 = `${BASE}/non-functional/NFR-001-response-time.md`;
const FR_002 = `${BASE}/functional/FR-002-naver-login.md`;
const FR_002_EDITED = [
  "---",
  "type: functional-requirement",
  "title: 네이버 로그인",
  "x-pm-status: in-review",
  "x-pm-requirement: /requirements/REQ-001-social-login.md",
  "x-pm-issue: https://github.com/acme/work/issues/2",
  "---",
  "# 네이버 로그인",
  "",
  "네이버 계정으로 로그인한다. (수정)",
  "",
].join("\n");

test("merged NFR shows issue comments and accepts a new one", async ({ page }) => {
  await loginAs(page, "carol");
  await page.goto(NFR_001);
  const section = page.getByRole("region", { name: "Issue 댓글" });
  await expect(section.getByText("응답 시간 기준을 확인 부탁드립니다")).toBeVisible();
  await section.getByLabel("의견").fill("   ");
  await section.getByRole("button", { name: "의견 남기기" }).click();
  await expect(section.getByText("의견을 입력하세요")).toBeVisible();
  await section.getByLabel("의견").fill("측정 환경도 알려주세요");
  await section.getByRole("button", { name: "의견 남기기" }).click();
  await expect(section.getByText("의견을 남겼습니다")).toBeVisible();
  await expect(section.getByRole("list", { name: "Issue 댓글 목록" }).getByText("측정 환경도 알려주세요")).toBeVisible();
  await shot(page, "57-doc-comments");
});

test("document under review points to review screen", async ({ page }) => {
  const { id } = await seedChangeRequest({
    repo: "acme/work",
    label: "pm:requirement",
    author: "carol",
    title: "[FR-002] 네이버 로그인 수정",
    files: { "docs/requirements/functional/FR-002-naver-login.md": FR_002_EDITED },
  });
  await loginAs(page, "carol");
  await page.goto(FR_002);
  const section = page.getByRole("region", { name: "Issue 댓글" });
  await expect(section.getByText("검토 화면에서 의견을 남기세요")).toBeVisible();
  await expect(section.getByRole("button", { name: "의견 남기기" })).toHaveCount(0);
  await expect(section.getByRole("link", { name: "검토 화면" })).toHaveAttribute("href", `/repos/acme/work/reviews/${id}`);
});
