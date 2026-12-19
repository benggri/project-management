import { expect, login, mockControl, shot, test } from "./helpers";

test.beforeEach(() => mockControl("reset"));
test.afterEach(() => mockControl("reset"));

test("01 로그인 페이지가 렌더링된다", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("프로젝트 관리 대시보드")).toBeVisible();
  await expect(page.getByText("GitHub로 로그인")).toBeVisible();
  await expect(page.getByText("요청·검토를 PR로 남기기 위해 저장소 읽기·쓰기 권한을 요청합니다.")).toBeVisible();
  await shot(page, "01-login-page");
});

test("02 로그인하면 저장소 목록에 acme/app이 보인다", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "저장소" })).toBeVisible();
  await expect(page.getByRole("link", { name: "acme/app" })).toBeVisible();
  await expect(page.getByText("@alice")).toBeVisible();
  await expect(page.getByText("docs/ 폴더로 관리할 저장소를 선택하세요.")).toBeVisible();
  await page.getByLabel("저장소 검색").fill("zzz-none");
  await expect(page.getByText("검색 결과가 없습니다")).toBeVisible();
  await page.getByLabel("저장소 검색").fill("ACME/APP");
  await expect(page.getByRole("link", { name: "acme/app" })).toBeVisible();
  await page.getByLabel("저장소 검색").fill("");
  await shot(page, "02-repos-after-login");
});

test("03 대시보드에 요약, 추적표, 멤버가 보인다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("heading", { name: "acme/app" })).toBeVisible();
  const pipeline = page.getByRole("list", { name: "진행 단계" });
  await expect(pipeline).toContainText("FR 1 · NFR 1");
  await expect(pipeline).toContainText("1/2 통과");

  await expect(page.getByRole("table", { name: "추적표" })).toHaveAttribute("aria-rowcount", "3");
  const row = page.getByRole("row", { name: /^FR-001/ });
  await expect(row).toContainText("승인");
  await expect(row).toContainText("REQ-001");
  await expect(row).toContainText("1/2");
  await expect(row).toContainText("실패 1");
  await expect(row).toContainText("RELEASE-2026-12-01");
  await expect(row).toContainText("v1.2.0");
  await expect(row).toContainText("태그 확인");
  await expect(row.getByText("+1")).toBeVisible();
  await expect(row).toContainText("RELEASE-2026-12-15");
  const rowHeights = await page
    .locator("#trace tbody tr:not([aria-hidden])")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  expect(rowHeights).toHaveLength(2);
  expect(rowHeights[0]).toBe(rowHeights[1]);

  const members = page.locator("section", { has: page.getByRole("heading", { name: "멤버" }) });
  await expect(members.getByRole("row", { name: /alice.*manager.*admin.*활성/ })).toBeVisible();
  await expect(members.getByRole("row", { name: /carol.*qa.*none.*접근 불가/ })).toBeVisible();
  await expect(members.getByRole("row", { name: /dave.*stakeholder.*read.*역할 지정 필요/ })).toBeVisible();
  await shot(page, "03-dashboard-acme-app");
});

test("추적표 필터 결과가 없으면 안내와 초기화를 보여주고 정렬 방향이 바뀐다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByLabel("요구사항 검색").fill("zzz-no-such-requirement");
  await expect(page.getByText("조건에 맞는 요구사항이 없습니다")).toBeVisible();
  await expect(page.getByText("FR/NFR 문서가 없습니다")).toHaveCount(0);
  await page.getByRole("button", { name: "필터 초기화" }).last().click();
  await expect(page.getByRole("row", { name: /^FR-001/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toBeVisible();

  const header = page.locator("#trace").getByRole("columnheader", { name: /요구사항/ });
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "descending");
  await header.getByRole("button").click();
  await expect(header).toHaveAttribute("aria-sort", "ascending");
  const task = page.locator("#trace").getByRole("columnheader", { name: /작업/ });
  await expect(task).toHaveAttribute("aria-sort", "none");
  await task.getByRole("button", { name: "작업", exact: true }).click();
  await expect(task).toHaveAttribute("aria-sort", "ascending");
});

test("04 깨진 front-matter는 경고로 표시된다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const warnings = page.locator("#warnings");
  await expect(warnings).toContainText(/경고 \d+건/);
  await expect(warnings).toContainText("docs/broken-note.md");
  await expect(warnings).toContainText("front-matter 파싱 실패");
  await expect(page.getByRole("row", { name: /^FR-001/ })).toBeVisible();
  await shot(page, "04-dashboard-warnings", warnings);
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
  await expect(page.getByText("GitHub로 로그인")).toBeVisible();
  await shot(page, "09-logged-out");
});

test("10 요구사항 검색은 일치하는 행만 남긴다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByLabel("요구사항 검색").fill("응답");
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^FR-001/ })).toHaveCount(0);
  await expect(page.getByText("2건 중 1건")).toBeVisible();
  await expect(page.getByRole("table", { name: "추적표" })).toHaveAttribute("aria-rowcount", "2");
  await shot(page, "10-trace-search");
});

test("11 실패 테스트 카드로 필터하고 초기화한다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByRole("button", { name: /실패 테스트/ }).first().click();
  await expect(page.getByRole("row", { name: /^FR-001/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toHaveCount(0);
  await expect(page.getByText("2건 중 1건")).toBeVisible();
  const reset = page.getByRole("button", { name: "필터 초기화" });
  await expect(reset).toBeVisible();
  await shot(page, "11-trace-filter-failed");
  await reset.click();
  await expect(page.getByText("2건 중 2건")).toBeVisible();
});

test("11b 실패 테스트만 체크박스로 필터한다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const box = page.getByRole("checkbox", { name: "실패 테스트만" });
  await box.click();
  await expect(box).toBeChecked();
  await expect(page.getByRole("row", { name: /^FR-001/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toHaveCount(0);
  await box.click();
  await expect(page.getByRole("row", { name: /^NFR-001/ })).toBeVisible();
});

test("12 검색 결과가 없으면 안내를 보여준다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByLabel("요구사항 검색").fill("없는값");
  await expect(page.getByText("조건에 맞는 요구사항이 없습니다")).toBeVisible();
  await shot(page, "12-trace-no-results");
});

test("13 작업 헤더로 정렬한다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const task = page.locator("#trace").getByRole("columnheader", { name: /작업/ });
  await task.getByRole("button", { name: "작업", exact: true }).click();
  await expect(task).toHaveAttribute("aria-sort", "ascending");
  await shot(page, "13-trace-sort");
});

test("14 다크 모드로 전환된다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByRole("button", { name: "테마 전환" }).click();
  await page.getByRole("menuitemradio", { name: /다크/ }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitemradio", { name: /다크/ })).toHaveCount(0);
  await shot(page, "14-dashboard-dark");
});

test("15 모바일에서는 표 래퍼만 가로 스크롤된다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.goto("/repos/acme/app");
  await expect(page.getByRole("row", { name: /^FR-001/ })).toBeVisible();
  await expect(page.locator("#charts").getByRole("heading", { name: "문서 변경 추이" })).toBeVisible();
  await expect(page.locator("#work").getByRole("table", { name: "작업", exact: true })).toBeAttached();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(375);
  await expect(page.getByRole("link", { name: "저장소", exact: true })).toBeVisible();
  await expect(page.getByText("acme/app").first()).toBeVisible();
  await shot(page, "15-dashboard-mobile");
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.locator("#charts")).toBeVisible();
  await expect(page.locator("#work")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(page.getByRole("link", { name: "저장소", exact: true })).toBeVisible();
  await shot(page, "15-dashboard-mobile-320");
  const trace = page.locator("#trace [role=grid], #trace table").first();
  const sticky = await trace.locator("tbody tr").first().locator("td").first().evaluate((el) => getComputedStyle(el).position);
  expect(sticky).toBe("static");
});

test("15b 태블릿(768px)에서 진행 단계 노드가 겹치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await login(page);
  await page.goto("/repos/acme/app");
  const items = page.getByRole("list", { name: "진행 단계" }).getByRole("listitem");
  await expect(items).toHaveCount(6);
  const boxes = await items.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right - 0.5);
  await shot(page, "15-dashboard-tablet-768");
});

test("16 저장소 검색은 일치하는 저장소만 남긴다", async ({ page }) => {
  await login(page);
  await page.getByLabel("저장소 검색").fill("empty");
  await expect(page.getByRole("link", { name: "acme/empty" })).toBeVisible();
  await expect(page.getByRole("link", { name: "acme/app" })).toHaveCount(0);
  await shot(page, "16-repos-search");
});

test("17 현황 차트 5개와 추이 요약이 보인다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const charts = page.locator("#charts");
  for (const title of ["요구사항 승인 상태", "작업 상태", "테스트 결과", "레이어별 작업 진행", "문서 변경 추이"]) {
    await expect(charts.getByRole("heading", { name: title })).toBeVisible();
  }
  await expect(charts.getByRole("img", { name: "요구사항 2건 중 승인 1건" })).toBeVisible();
  await expect(charts.getByRole("img", { name: "최근 30일 docs/ 커밋 4건" })).toBeVisible();
  await expect(charts.locator("svg[tabindex]")).toHaveCount(0);
  await expect(charts.getByRole("listitem").filter({ hasText: /^커밋\s*4$/ })).toBeVisible();
  await shot(page, "17-charts", charts);
});

test("18 차트를 표로 볼 수 있다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const card = page
    .locator("#charts")
    .getByTestId("chart-card")
    .filter({ has: page.getByRole("heading", { name: "요구사항 승인 상태" }) });
  const toggle = card.getByRole("button", { name: "표로 보기" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(card.getByRole("row", { name: /승인\s*1/ })).toBeVisible();
  await shot(page, "18-charts-table", card);
});

test("19 다크 모드에서도 차트가 보인다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  await page.getByRole("button", { name: "테마 전환" }).click();
  await page.getByRole("menuitemradio", { name: /다크/ }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.keyboard.press("Escape");
  const charts = page.locator("#charts");
  await expect(charts.getByRole("img", { name: "요구사항 2건 중 승인 1건" })).toBeVisible();
  await shot(page, "19-charts-dark", charts);
});

test("20 커밋 조회가 실패하면 추이 차트만 오류를 보여준다", async ({ page }) => {
  await mockControl("commits-fail");
  await login(page);
  await page.goto("/repos/acme/app");
  await expect(page.getByText("변경 추이를 불러오지 못했습니다")).toBeVisible();
  await expect(page.getByRole("table", { name: "추적표" })).toHaveAttribute("aria-rowcount", "3");
  await expect(page.getByRole("img", { name: "요구사항 2건 중 승인 1건" })).toBeVisible();
  await shot(page, "20-activity-error", page.locator("#charts"));
});

test("21 대량 저장소는 가상화되어 키보드로 마지막 행에 도달한다", async ({ page }) => {
  test.setTimeout(60_000);
  await login(page);
  await page.goto("/repos/acme/large");
  await expect(page.getByRole("heading", { name: "acme/large" })).toBeVisible();
  await expect(page.getByText("최근 300건까지만 집계")).toBeVisible();

  const trace = page.locator("#trace");
  const traceTable = trace.getByRole("table", { name: "추적표" });
  await expect(traceTable).toHaveAttribute("aria-rowcount", "2001");
  expect(await traceTable.locator("tbody tr").count()).toBeLessThan(100);
  await trace.getByRole("region", { name: "추적표" }).focus();
  await page.keyboard.press("End");
  await expect(traceTable.getByRole("row", { name: /^FR-2000/ })).toBeVisible();
  expect(await traceTable.locator("tbody tr").count()).toBeLessThan(100);

  const work = page.locator("#work");
  const workTable = work.getByRole("table", { name: "작업", exact: true });
  await workTable.scrollIntoViewIfNeeded();
  await expect(workTable).toHaveAttribute("aria-rowcount", "5061");
  expect(await workTable.locator("tbody tr").count()).toBeLessThan(100);
  await work.getByRole("region", { name: "작업 목록" }).focus();
  await page.keyboard.press("End");
  await expect(workTable.getByRole("row", { name: /^TASK-5000/ })).toBeVisible();
  await work.getByLabel("작업 검색").fill("TASK-4999");
  await expect(work.getByText("5,060건 중 1건")).toBeVisible();
  await expect(workTable.getByRole("row", { name: /^TASK-4999/ })).toBeVisible();
  await work.getByLabel("작업 검색").fill("");
  await shot(page, "21-large-virtualized", trace);
});

test("22 열 손잡이를 키보드로 옮기면 순서가 유지되고 초기화된다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const trace = page.locator("#trace");
  const handles = trace.getByRole("button", { name: /^열 이동: / });
  const order = async () =>
    (await handles.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""))).map((l) =>
      l.replace("열 이동: ", ""),
    );
  await expect(handles.first()).toBeVisible();
  const before = await order();
  const iApprove = before.findIndex((t) => t === "승인");
  const iType = before.findIndex((t) => t === "유형");
  expect(iApprove).toBe(iType + 1);

  const reset = trace.getByRole("button", { name: "추적표 열 순서 초기화" });
  await expect(reset).toBeDisabled();
  await expect(trace.getByRole("button", { name: "열 이동: 승인" })).toHaveAttribute(
    "aria-roledescription",
    "이동 가능한 열",
  );
  const approveHandle = trace.getByRole("button", { name: "열 이동: 승인" });
  // dnd-kit은 키 리스너를 집은 직후 비동기로 붙이고 이동 위치도 비동기로 잰다. 집은 열이 자기 위치 위로 측정됐다는 안내를 기다려 키 입력이 앞서지 않게 한다.
  const live = page.getByRole("status").filter({ hasText: "열" });
  await approveHandle.focus();
  await page.keyboard.press("Space");
  await expect(approveHandle).toHaveAttribute("aria-pressed", "true");
  await expect(live).toContainText("승인 열이 승인 열 위치로 이동했습니다");
  await page.keyboard.press("ArrowLeft");
  await expect(live).toContainText("승인 열이 유형 열 위치로 이동했습니다");
  await page.keyboard.press("Escape");
  await expect(live).toContainText("승인 열 이동을 취소했습니다");
  await expect(approveHandle).not.toHaveAttribute("aria-pressed", "true");
  expect(await order()).toEqual(before);
  await expect(reset).toBeDisabled();
  await approveHandle.focus();
  await page.keyboard.press("Space");
  await expect(live).toContainText("승인 열이 승인 열 위치로 이동했습니다");
  await page.keyboard.press("ArrowLeft");
  await expect(live).toContainText("승인 열이 유형 열 위치로 이동했습니다");
  await page.keyboard.press("Space");
  await expect(live).toContainText("승인 열을 유형 열 위치에 놓았습니다");
  await expect(reset).toBeEnabled();
  const moved = await order();
  expect(moved.findIndex((t) => t === "승인")).toBeLessThan(moved.findIndex((t) => t === "유형"));

  await page.reload();
  await expect(reset).toBeEnabled();
  expect(await order()).toEqual(moved);
  await shot(page, "22-column-reorder", trace);

  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(trace.getByRole("region", { name: "추적표" })).toBeFocused();
  expect(await order()).toEqual(before);
});

test("23 작업 목록은 검색·상태 필터와 Epic/Story 열을 제공한다", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const work = page.locator("#work");
  const grid = work.getByRole("table", { name: "작업", exact: true });
  await expect(grid).toHaveAttribute("aria-rowcount", "6");
  for (const id of ["EPIC-001", "STORY-001", "TASK-001", "TASK-002", "BUG-001"]) {
    await expect(grid.getByRole("row", { name: new RegExp(`^${id}`) })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: /작업\s*5/ })).toBeVisible();
  const row = grid.getByRole("row", { name: /^TASK-001/ });
  await expect(row.getByRole("cell", { name: "EPIC-001" })).toBeVisible();
  await expect(row.getByRole("cell", { name: "STORY-001" })).toBeVisible();

  await shot(page, "23-work-grid", work);

  await work.getByLabel("작업 검색").fill("bob");
  await expect(work.getByText("5건 중 2건")).toBeVisible();
  await work.getByLabel("작업 검색").fill("");
  await work.getByRole("combobox", { name: "작업 상태" }).click();
  await page.getByRole("option", { name: "열림" }).click();
  await expect(work.getByText("5건 중 1건")).toBeVisible();
  await expect(grid.getByRole("row", { name: /^BUG-001/ })).toBeVisible();
  await work.getByLabel("작업 검색").fill("없는값");
  await expect(work.getByText("조건에 맞는 작업이 없습니다")).toBeVisible();
});

test("sidebar marks dashboard current", async ({ page }) => {
  await login(page);
  await page.goto("/repos/acme/app");
  const nav = page.getByRole("navigation", { name: "저장소 메뉴" });
  await expect(nav.getByRole("link", { name: "대시보드" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: /검토 중/ })).toBeVisible();
  await expect(nav.getByRole("link", { name: "저장소 목록" })).toBeVisible();
  await expect(page.locator("main#main")).toHaveCount(1);
});
