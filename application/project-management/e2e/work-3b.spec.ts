import type { Page } from "@playwright/test";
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

const STORY_DIR = `/repos/acme/work/docs/development/epic/EPIC-001-auth/story/STORY-001-kakao/task`;
const TASK_001 = `${STORY_DIR}/TASK-001-login-button.md`;
const TASK_002 = `${STORY_DIR}/TASK-002-oauth-api.md`;
const TASK_004 = `${STORY_DIR}/TASK-004-logout.md`;
const frontMatter = (page: Page, key: string) => page.getByRole("row", { name: new RegExp(`^${key}\\b`) });

test("developer changes own task status on detail", async ({ page }) => {
  await loginAs(page, "dave");
  await page.goto(TASK_002);
  const section = page.getByRole("region", { name: "편집" });
  await section.getByLabel("상태").selectOption({ label: "리뷰" });
  await section.getByRole("button", { name: "상태 저장" }).click();
  await expect(section.getByText("TASK-002 상태를 바꿨습니다")).toBeVisible();
  await shot(page, "58-doc-edit-status");
  await page.reload();
  await expect(frontMatter(page, "x-pm-status")).toContainText("review");
});

test("developer cannot edit title or assignment", async ({ page }) => {
  await loginAs(page, "dave");
  await page.goto(TASK_002);
  const section = page.getByRole("region", { name: "편집" });
  await expect(section.getByText("manager 역할이 필요합니다")).toHaveCount(2);
  await expect(section.getByRole("button", { name: "담당 저장" })).toBeDisabled();
  await expect(section.getByRole("button", { name: "제목·본문 수정" })).toBeDisabled();
});

test("manager reassigns with layer and edits body", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto(TASK_004);
  const section = page.getByRole("region", { name: "편집" });
  await section.getByLabel("레이어").selectOption({ label: "Backend" });
  await section.getByLabel("담당자").selectOption("dave");
  await section.getByRole("button", { name: "담당 저장" }).click();
  await expect(section.getByText("TASK-004 담당·레이어를 바꿨습니다")).toBeVisible();
  await page.reload();
  await expect(frontMatter(page, "x-pm-layer")).toContainText("backend");
  await expect(frontMatter(page, "x-pm-assignee")).toContainText("dave");

  await page.goto(TASK_001);
  await section.getByRole("button", { name: "제목·본문 수정" }).click();
  await section.getByRole("textbox", { name: "제목" }).fill("로그인 버튼");
  await page.getByRole("textbox", { name: "본문" }).fill("고친 본문");
  await section.getByRole("button", { name: "저장", exact: true }).click();
  await expect(section.getByText("TASK-001 문서를 저장했습니다")).toBeVisible();
  await shot(page, "59-doc-edit-body");
  await page.reload();
  await expect(page.getByText("고친 본문")).toBeVisible();
  await expect(frontMatter(page, "x-note")).toContainText("디자인 확정");
});

test("read-only viewer sees a single refusal line instead of the edit section", async ({ page }) => {
  await loginAs(page, "erin");
  await page.goto(TASK_002);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TASK-002");
  await expect(page.getByRole("region", { name: "편집" })).toHaveCount(0);
  await expect(page.getByRole("article").getByText("저장소 쓰기 권한이 없습니다")).toHaveCount(1);
});
