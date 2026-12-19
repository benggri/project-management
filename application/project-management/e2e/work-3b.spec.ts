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
  // 편집 영역 대신 거부 한 줄 + 비활성 [대체·폐기] 버튼의 사유 한 줄
  await expect(page.getByRole("article").getByText("저장소 쓰기 권한이 없습니다")).toHaveCount(2);
});

const FR_001 = `${BASE}/functional/FR-001-kakao-login.md`;
const TEST_001 = "/repos/acme/work/docs/test/TEST-001-kakao-login.md";

test("qa creates test, readies it, records failure then pass", async ({ page }) => {
  await loginAs(page, "frank");
  await page.goto(FR_001);
  await page.getByRole("link", { name: "테스트 작성" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "새 테스트" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "FR-001 카카오 로그인" })).toBeChecked();
  await page.getByLabel("제목").fill("카카오 로그인 실패 처리");
  await shot(page, "60-test-new");
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText("TEST-002을(를) 만들었습니다")).toBeVisible();
  await page.getByRole("link", { name: "TEST-002", exact: true }).click();

  const record = page.getByRole("region", { name: "결과 기록" });
  await expect(record.getByText("준비(ready) 상태로 바꾼 뒤 기록하세요")).toBeVisible();
  const edit = page.getByRole("region", { name: "편집" });
  await edit.getByLabel("상태").selectOption({ label: "준비" });
  await edit.getByRole("button", { name: "상태 저장" }).click();
  await expect(edit.getByText("TEST-002 상태를 바꿨습니다")).toBeVisible();

  await page.reload();
  await record.getByRole("radio", { name: "실패" }).check();
  await record.getByLabel("메모").fill("토큰 만료 시 오류");
  await record.getByRole("button", { name: "기록", exact: true }).click();
  await expect(record.getByText("실행 결과를 기록했습니다(실패)")).toBeVisible();
  await expect(record.getByRole("link", { name: "버그 만들기" })).toBeVisible();
  await shot(page, "61-test-record-failed");

  await page.reload();
  await record.getByRole("radio", { name: "통과" }).check();
  await record.getByRole("button", { name: "기록", exact: true }).click();
  await expect(record.getByText("실행 결과를 기록했습니다(통과)")).toBeVisible();
  await page.reload();
  await expect(frontMatter(page, "x-pm-status")).toContainText("passed");
  await expect(page.getByRole("row", { name: /frank/ })).toHaveCount(2);
});

test("failed TEST submit keeps the body", async ({ page }) => {
  await loginAs(page, "frank");
  await page.goto(FR_001);
  await page.getByRole("link", { name: "테스트 작성" }).click();
  await page.getByLabel("제목").fill("본문 유지 확인");
  await page.getByRole("textbox", { name: "본문" }).fill("남아 있어야 하는 본문");
  await page.getByRole("checkbox", { name: "FR-001 카카오 로그인" }).uncheck();
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText("연결 요구사항을 1개 이상 고르세요")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "본문" })).toHaveValue("남아 있어야 하는 본문");
  await expect(page.getByLabel("제목")).toHaveValue("본문 유지 확인");
});

test("broken run history is refused", async ({ page }) => {
  await loginAs(page, "frank");
  await page.goto(TEST_001);
  const record = page.getByRole("region", { name: "결과 기록" });
  await record.getByRole("radio", { name: "통과" }).check();
  await record.getByRole("button", { name: "기록", exact: true }).click();
  await expect(record.getByText('실행 이력 표를 읽을 수 없습니다. 문서의 "## 실행 이력" 표를 확인하세요')).toBeVisible();
  await shot(page, "62-test-history-broken");
  await page.reload();
  await expect(frontMatter(page, "x-pm-status")).toContainText("ready");
});

test("qa files bug from failed test", async ({ page }) => {
  await loginAs(page, "frank");
  await page.goto(TEST_001);
  await page.getByRole("link", { name: "버그 만들기" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "새 버그" })).toBeVisible();
  await expect(page.getByLabel("스토리")).toHaveValue(/STORY-001-kakao\/story\.md$/);
  await expect(page.getByRole("textbox", { name: "본문" })).toHaveValue(/관련 TEST: TEST-001/);
  await shot(page, "63-bug-new");
  await page.getByLabel("제목").fill("토큰 갱신 실패");
  await expect(page.getByLabel("레이어").getByRole("option", { name: "레이어 없음" })).toHaveCount(1);
  await page.getByLabel("레이어").selectOption({ label: "BE" });
  await page.getByLabel("담당자").selectOption("dave");
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText("BUG-002을(를) 만들었습니다")).toBeVisible();
  await shot(page, "64-bug-created");
  await page.getByRole("link", { name: "BUG-002", exact: true }).click();
  await expect(page).toHaveURL(/\/story\/STORY-001-kakao\/bug\/BUG-002\.md$/);
  await expect(frontMatter(page, "x-pm-tests")).toContainText("TEST-001");
  await expect(frontMatter(page, "x-pm-status")).toContainText("open");
});

test("manager creates release and marks released after tag", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto("/repos/acme/work");
  await page.getByRole("link", { name: "새 릴리스" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "새 릴리스" })).toBeVisible();
  await page.getByLabel("날짜").fill("2026-12-20");
  await page.getByLabel("제목").fill("1.1.0");
  await page.getByLabel("태그").fill("v1.1.0");
  await page.getByRole("checkbox", { name: /^FR-001/ }).check();
  await expect(page.getByRole("checkbox", { name: /TASK-001/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /TASK-004/ })).toBeChecked();
  await page.getByRole("checkbox", { name: /TASK-004/ }).uncheck();
  await page.getByRole("checkbox", { name: /^FR-001/ }).uncheck();
  await page.getByRole("checkbox", { name: /^FR-001/ }).check();
  await expect(page.getByRole("checkbox", { name: /TASK-004/ })).not.toBeChecked();
  await shot(page, "65-release-new");
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText("RELEASE-2026-12-20을(를) 만들었습니다")).toBeVisible();
  await page.getByRole("link", { name: "RELEASE-2026-12-20", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/release\/RELEASE-2026-12-20\.md$/);
  await expect(page.getByRole("button", { name: "released로 바꾸기" })).toBeDisabled();
  await expect(page.getByText("태그 v1.1.0가 acme/work에 없습니다. 태그를 만든 뒤 다시 시도하세요")).toBeVisible();
  await shot(page, "66-release-no-tag");
  await mockControl("seed-tag", { repo: "acme/work", tag: "v1.1.0" });
  await page.reload();
  await page.getByRole("button", { name: "released로 바꾸기" }).click();
  await expect(page.getByText("RELEASE-2026-12-20 상태를 바꿨습니다")).toBeVisible();
  await page.reload();
  await expect(frontMatter(page, "x-pm-status")).toContainText("released");
  await expect(page.getByRole("button", { name: "planned로 되돌리기" })).toBeEnabled();
  await shot(page, "67-release-released");
});

test("same date release is refused", async ({ page }) => {
  await loginAs(page, "bob");
  await page.goto("/repos/acme/work/releases/new");
  await page.getByLabel("날짜").fill("2026-12-01");
  await page.getByLabel("제목").fill("dup");
  await page.getByLabel("태그").fill("v9");
  await page.getByRole("checkbox", { name: /^FR-001/ }).check();
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText("같은 날짜의 릴리스가 이미 있습니다")).toBeVisible();
});

test("developer sees disabled new release", async ({ page }) => {
  await loginAs(page, "dave");
  await page.goto("/repos/acme/work");
  const nav = page.getByRole("navigation", { name: "저장소 메뉴" });
  await expect(nav.getByRole("link", { name: "새 릴리스" })).toHaveCount(0);
  await expect(nav.getByText("새 릴리스")).toHaveAttribute("aria-disabled", "true");
  await expect(nav.getByText("다음 역할 중 하나가 필요합니다: owner, manager")).toBeVisible();
});

test("my work is shown to a read-only member who has a role", async ({ page }) => {
  await loginAs(page, "erin");
  await page.goto("/repos/acme/work");
  const waiting = page.locator("#my-work").getByRole("region", { name: "테스트 대기" });
  await expect(waiting.getByRole("link", { name: /TASK-003/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "섹션" }).getByRole("link", { name: "내 할 일" })).toBeVisible();
});

test("my work per role", async ({ page }) => {
  const section = () => page.locator("#my-work");

  await loginAs(page, "dave");
  await page.goto("/repos/acme/work");
  const assigned = section().getByRole("region", { name: "내 할당" });
  await expect(assigned.getByRole("link", { name: /TASK-001/ })).toBeVisible();
  await expect(assigned.getByRole("link", { name: /BUG-001/ })).toBeVisible();
  await expect(assigned.getByRole("link", { name: /OPS-001/ })).toHaveCount(0);
  await shot(page, "68-my-work-dave");

  await loginAs(page, "frank");
  await page.goto("/repos/acme/work");
  const waiting = section().getByRole("region", { name: "테스트 대기" });
  await expect(waiting.getByRole("link", { name: /TASK-003/ })).toBeVisible();
  await expect(waiting.getByRole("link", { name: /TEST-001/ })).toBeVisible();
  await shot(page, "69-my-work-frank");

  await loginAs(page, "alice");
  await page.goto("/repos/acme/work");
  await expect(section().getByRole("region", { name: "승인 대기" }).getByText("할 일이 없습니다")).toBeVisible();
  await shot(page, "70-my-work-alice");

  await loginAs(page, "carol");
  await page.goto("/repos/acme/work");
  const progress = section().getByRole("region", { name: "내 REQ 진행" });
  await expect(progress.getByRole("link", { name: /REQ-001/ })).toBeVisible();
  await expect(progress.getByText("수락 · 요구사항 3 · 작업 0/5 · 테스트 0/1 · 배포 있음")).toBeVisible();
  await shot(page, "71-my-work-carol");

  await loginAs(page, "bob");
  await page.goto("/repos/acme/work");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.locator("#my-work")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "섹션" }).getByRole("link", { name: "내 할 일" })).toHaveCount(0);
});
