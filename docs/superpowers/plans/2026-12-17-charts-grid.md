# 차트·가상화 그리드 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 대시보드에 상태 분포·추이 차트 5개와, TanStack Table + Virtual + dnd-kit 기반 `DataGrid`(추적표·새 작업 목록)를 추가한다.

**Architecture:** 집계는 `lib/pm`의 순수 함수(서버)에서 직렬화 가능한 값으로 만든다. 추이는 `VcsClient.listCommitDates`로 별도 `<Suspense>` 경계에서 스트리밍한다. 화면은 클라이언트 컴포넌트(`DataGrid`, 차트)이며 shadcn은 Facade(`@/components/shared/ui`)로만 쓴다.

**Tech Stack:** Next 16.5 (cacheComponents), React 19.3, `@tanstack/react-table` 9.x, `@tanstack/react-virtual` 3.x, `@dnd-kit/core` 6 + `@dnd-kit/sortable` 10, shadcn `chart`(Recharts 3), vitest 5 + msw 3, Playwright.

**Spec:** `docs/requirements/2026-12-17/03/CHARTS-GRID.md` (상위: `01/INIT.md`, `02/UI.md`)

모든 경로는 `application/project-management/` 기준(문서·스크린샷 경로는 저장소 루트 기준).

## Global Constraints

- shadcn 컴포넌트는 `@/components/shared/ui` Facade로만 import(ESLint 강제). 새 shadcn 컴포넌트(`chart`)는 Facade에 re-export.
- 서버 코드는 `@/lib/vcs`만 사용, `lib/vcs/github/**`는 `lib/vcs` 밖에서 import 금지. 새 VCS 메서드는 서비스 중립 이름.
- 클라이언트 컴포넌트에 `ParsedDoc`·문서 본문·토큰을 넘기지 않는다. 넘기는 값은 원시값·배열·평범한 객체만.
- `cacheComponents: true`: 동적 데이터는 `<Suspense>` 아래. 서버 렌더와 첫 클라이언트 렌더 결과가 같아야 한다(`localStorage`는 `useSyncExternalStore` + 서버 스냅샷 = 기본값).
- 상태 표시는 아이콘 + 한국어 텍스트 + 색(`StatusBadge`, `status-labels`). 차트 계열은 범례 라벨 + 값을 함께 표시.
- 차트 색 토큰: success `--success`, warning `--warning`, danger `--danger`, info(in-progress) `--chart-2`, neutral `--muted-foreground`, 라인 `--chart-1`. 같은 톤 두 값은 불투명도 100%/60%.
- 건수 표기 `"{total}건 중 {shown}건"`. 그리드 localStorage 키 `pm:grid:{gridId}:columns`, gridId `trace` / `work`. 버튼 문구 `열 순서 초기화`, 손잡이 `aria-label="열 이동: {열 이름}"`, 토글 `표로 보기`.
- 커밋 작성자 benggri, `Co-authored-by` 트레일러 금지, 경로를 명시해 stage, `.env.local` 금지.
- 검증 명령(각 Task 끝): `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e` 모두 PASS. 기존 E2E는 문구가 바뀌면 단언을 갱신하되 시나리오를 지우지 않는다.

## Review Focus

1. **저장된 열 순서가 있는 상태에서 새로고침** — 하이드레이션 경고 없이 기본 순서로 렌더 후 저장 순서로 바뀐다. → Task 2 `normalizeColumnOrder` 단위 테스트 + Task 6 E2E(새로고침 후 유지, 콘솔 가드).
2. **커밋 API 실패** — 추이 차트만 "변경 추이를 불러오지 못했습니다", 나머지 대시보드 정상. 0 그래프 금지. → Task 1 `loadActivity` 테스트 + Task 6 E2E(`commits-fail`).
3. **KST 날짜 경계** — UTC 15:00 이후 커밋은 다음 날(KST)로 집계, 30일 창 바깥 커밋 무시. → Task 1 `buildActivity` 테스트.
4. **수천 행에서 키보드 사용자** — 스크롤 영역에 포커스 후 End/PageDown으로 마지막 행까지 도달, DOM 행 100개 미만. → Task 6 E2E `acme/large`.
5. **필터 결과 0건·데이터 0건** — 그리드 대신 기존 빈 상태 문구(추적표 `조건에 맞는 요구사항이 없습니다` / `FR/NFR 문서가 없습니다`, 작업 `조건에 맞는 작업이 없습니다` / `작업 문서가 없습니다`), `aria-rowcount`는 필터 후 행 수 + 1. → Task 3·5 E2E.

---

### Task 1: 집계·추이 데이터 계층

**Files:**
- Create: `src/lib/pm/charts.ts`, `src/lib/pm/work.ts`, `src/lib/pm/activity.ts`, 테스트 `src/lib/pm/{charts,work,activity}.test.ts`
- Modify: `src/lib/vcs/types.ts`, `src/lib/vcs/github/client.ts`(+ 기존 msw 테스트 파일에 케이스 추가), `src/lib/pm/graph.ts`(`resolvedLinks` export), `src/lib/pm/load-dashboard.ts`

**Interfaces (Produces):**
```ts
// charts.ts
export interface Count { key: string; count: number }          // key: 상태 값 또는 "none"
export const REQUIREMENT_STATUSES = ["draft", "in-review", "approved", "changes-requested"] as const;
export const TASK_STATUSES = ["todo", "in-progress", "review", "testing", "done"] as const;
export const TEST_STATUSES = ["passed", "failed", "ready", "draft"] as const;
export const LAYERS = ["frontend", "bff", "backend", "db", "infra"] as const;
export interface ChartData {
  requirementStatus: Count[]; // REQUIREMENT_STATUSES 순서 + "none", 모든 키 포함(0 포함)
  taskStatus: Count[];        // TASK_STATUSES + "none"
  testStatus: Count[];        // TEST_STATUSES + "none"
  tasksByLayer: { layer: string; counts: Record<string, number> }[]; // LAYERS + "unassigned" 순서, Task가 1건 이상인 레이어만, counts 키 = TASK_STATUSES + "none"
}
export function buildChartData(docs: ParsedDoc[]): ChartData;
// work.ts
export type WorkType = "epic" | "story" | "task" | "ops-task" | "bug";
export const WORK_STATUS_ORDER = ["todo", "open", "in-progress", "review", "testing", "done", "closed"] as const;
export interface WorkItemView {
  key: string; id: string | null; title: string; path: string; type: WorkType;
  status: string | null; assignee: string | null; layer: string | null;
  epic: string | null; story: string | null; requirementCount: number;
}
export function buildWorkItems(g: DocGraph): WorkItemView[];
// activity.ts
export interface ActivityPoint { date: string; count: number }  // date: "YYYY-MM-DD"(KST)
export type ActivityResult =
  | { kind: "ok"; points: ActivityPoint[]; total: number; truncated: boolean; from: string }
  | { kind: "error" };
export function activitySince(now: Date): Date;                 // KST 기준 29일 전 00:00의 시각
export function buildActivity(dates: string[], now: Date, truncated: boolean): Extract<ActivityResult, { kind: "ok" }>;
export function loadActivity(vcs: VcsClient, ref: RepoRef, branch: string, now?: Date): Promise<ActivityResult>;
// vcs/types.ts — VcsClient에 추가
listCommitDates(repo: RepoRef, branch: string, path: string, since: Date): Promise<{ dates: string[]; truncated: boolean }>;
// load-dashboard.ts — DashboardResult "ok"에 추가
charts: ChartData; work: WorkItemView[];
```

- [ ] **Step 1: 실패하는 테스트 작성**
  - `buildChartData`: 목록 밖 상태 값·상태 없음은 `"none"`; FR+NFR만 요구사항으로 셈; `x-pm-layer` 없음/목록 밖 값 → `"unassigned"`; Task 0건 레이어는 빠짐.
  - `buildWorkItems`: 유형 5종만 포함(그 외 type 제외); Task 행의 `story`/`epic`은 `graph.parentOf` 체인의 story/epic ID(없으면 null); Story 행은 `epic`만; Epic 행은 둘 다 null. Epic/Story 상태 규칙(스펙 §7-2): 폴더 아래 `type: task`가 없으면 null, 모두 done → `"done"`, 모두 todo → `"todo"`, 그 외 `"in-progress"`. `requirementCount` = 실제 존재하는 `x-pm-requirements` 링크 수. `assignee`·`layer`는 문자열일 때만.
  - `buildActivity`: `now = 2026-12-17T03:00:00Z`(KST 12:00) → 30개 점, 첫 날 `2026-11-18`, 마지막 `2026-12-17`, 빈 날 0. `2026-12-16T15:30:00Z` 커밋 → `2026-12-17`로 집계. 창 밖 커밋 무시. `truncated=true`이면 받은 가장 오래된 커밋의 KST 날짜(`from`)부터만 점을 만든다. `total` = 점 count 합.
  - `activitySince(2026-12-17T03:00:00Z)` → `2026-11-17T15:00:00.000Z`.
  - `loadActivity`: `listCommitDates`가 일반 오류를 던지면 `{ kind: "error" }`; `VcsAuthError`는 다시 던짐.
  - GitHub `listCommitDates`(msw): `GET /repos/o/r/commits?sha=main&path=docs&since=…&per_page=100` 호출, `commit.committer.date` 반환, `Link: rel="next"` 따라 최대 3페이지, 3페이지 뒤에도 next가 있으면 `truncated: true`.
  - `loadDashboard` 기존 테스트에 `charts`·`work` 값 단언 추가.
- [ ] **Step 2:** `npm test` → 새 테스트 FAIL 확인.
- [ ] **Step 3:** 구현. GitHub 구현은 기존 `http.ts` 페이지 처리 헬퍼가 있으면 재사용. `loadActivity`는 `activitySince(now)`로 since 계산, path `"docs"`.
- [ ] **Step 4:** 검증 명령 전부 PASS.
- [ ] **Step 5: 커밋** — `feat(pm): chart aggregates, work items and docs commit activity`

### Task 2: `DataGrid` 공통 컴포넌트

**Files:**
- Create: `src/components/shared/data-grid/data-grid.tsx`(client), `src/components/shared/data-grid/column-order.ts`, `src/components/shared/data-grid/column-order.test.ts`, 필요 시 같은 폴더에 보조 파일
- Modify: `package.json`(의존성 `@tanstack/react-table`, `@tanstack/react-virtual`, `@dnd-kit/core`, `@dnd-kit/sortable`, 필요 시 `@dnd-kit/modifiers`, `@dnd-kit/utilities`)

**Interfaces (Produces):**
```ts
export function normalizeColumnOrder(saved: unknown, defaults: string[]): string[];
export function useColumnOrder(gridId: string, defaults: string[]): {
  order: string[]; setOrder: (o: string[]) => void; reset: () => void; isDefault: boolean;
};
export interface DataGridProps<T> {
  gridId: string;                    // "trace" | "work"
  label: string;                     // 스크롤 영역·표 aria-label
  data: T[];                         // 이미 필터된 행
  columns: ColumnDef<T, any>[];      // 모든 열은 id와 문자열 header 이름(meta.label)을 가짐. 첫 열 고정
  getRowId: (row: T) => string;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  rowHeight?: number;                // 기본 44
  toolbarEnd?: ReactNode;            // 건수 표시 등. `열 순서 초기화` 버튼은 DataGrid가 그린다
}
export function DataGrid<T>(props: DataGridProps<T>): JSX.Element;
```

- [ ] **Step 1: 실패하는 테스트** — `normalizeColumnOrder`: 배열 아님/JSON 깨짐 결과(=`null`) → defaults; 모르는 id 제거; 빠진 id는 defaults에서의 위치 기준으로 삽입; 중복 제거; 첫 열(defaults[0])은 항상 맨 앞.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 구현.
  - `useColumnOrder`: `useSyncExternalStore`(서버 스냅샷 = defaults, `storage` 이벤트 구독), 저장 값은 JSON 배열, `reset`은 키 삭제.
  - `DataGrid`: TanStack Table(`getCoreRowModel`, `getSortedRowModel`, `state: { sorting, columnOrder }`, `manualFiltering` 없음 — 받은 data 그대로). TanStack Virtual로 행 가상화(스크롤 영역 `max-h-[min(70vh,640px)]`, `overflow-auto`, `tabIndex={0}`, `role="region"`, `aria-label`), 헤더 sticky. `<table aria-rowcount={data.length + 1}>`, 헤더 행 `aria-rowindex=1`, 데이터 행 `aria-rowindex={i + 2}`. 정렬 가능한 열 헤더: 기존 추적표와 같은 정렬 버튼 + `<th aria-sort>`. 첫 열 외 헤더에 dnd-kit sortable 손잡이 버튼(`GripVertical`, `aria-label="열 이동: {label}"`), `KeyboardSensor` + `sortableKeyboardCoordinates`, 가로 이동만, `accessibility.announcements`·`screenReaderInstructions` 한국어. 툴바: `toolbarEnd` + `열 순서 초기화`(isDefault면 disabled).
  - shadcn `Table*` 컴포넌트를 Facade로 사용(필요하면 table 요소를 직접 써도 토큰 클래스는 동일하게).
- [ ] **Step 4:** 검증 명령 전부 PASS(이 Task에서는 아직 화면에 쓰지 않음).
- [ ] **Step 5: 커밋** — `feat(ui): virtualized DataGrid with draggable column order`

### Task 3: 추적표를 `DataGrid`로 이전하고 대시보드 배치 재구성

**Files:**
- Create: `src/components/dashboard/dashboard-sections.tsx`(client), `src/components/dashboard/attention-cards.tsx`
- Modify: `src/components/dashboard/trace-explorer.tsx`, `section-nav.tsx`, `dashboard-content.tsx`, `src/lib/pm/view.ts`(+ 테스트), `e2e/dashboard.spec.ts`

**Interfaces:**
- Consumes: Task 1 `ChartData`, `WorkItemView[]`; Task 2 `DataGrid`.
- Produces:
```ts
// dashboard-sections.tsx — 추적표 필터 상태를 소유하고 주의 카드·섹션 내비·추적표를 묶는다
export function DashboardSections(props: {
  views: TraceView[]; attention: Attention; workCount: number; memberCount: number | null;
  charts: ReactNode;   // #charts 섹션 내용(서버에서 만든 트리)
  work: ReactNode;     // #work 섹션 내용
}): JSX.Element;
// trace-explorer.tsx — 필터를 외부에서 제어
export function TraceExplorer(props: { views: TraceView[]; filter: TraceFilter; onFilterChange: (f: TraceFilter) => void }): JSX.Element;
// section-nav.tsx
export function SectionNav(props: { work: number; warnings: number; members: number | null }): JSX.Element; // 차트 · 추적표 · 작업 N · 경고 N · 멤버 N
```

- [ ] **Step 1:** `view.ts`의 정렬을 TanStack 열 정의에서 쓸 비교 함수로 바꾼다: `compareTraceId(a, b)`(숫자 인식 한국어), `traceMetric(v, "tasks" | "tests"): number | undefined`(분모 0 → undefined, 열 정의에 `sortUndefined: "last"`). `sortTraces`가 더는 쓰이지 않으면 제거하고 테스트를 새 함수 기준으로 바꾼다(기존 정렬 기대값 유지: 분모 0은 오름·내림 모두 마지막).
- [ ] **Step 2:** 배치: `RepoMeta → PipelineCards → AttentionCards → SectionNav(sticky) → #charts(charts) → #trace(TraceExplorer) → #work(work) → Separator → 경고 → 멤버`. 이 Task에서 `charts`·`work` 자리는 빈 섹션 제목만(`현황 차트`, `작업`) 렌더해도 된다(Task 4·5가 채움). 주의 카드 동작(필터 적용 + `#trace`로 이동, 경고 카드는 `#warnings`)은 유지.
- [ ] **Step 3:** 추적표 열을 `DataGrid`(gridId `trace`)로: 요구사항(고정, 정렬) · 유형 · 승인 · 상위 REQ · Task(정렬, 진행 막대) · 테스트(정렬, 진행 막대 + 실패 배지) · 배포. 검색·필터·건수·빈 상태 두 가지·필터 초기화는 기존 그대로.
- [ ] **Step 4:** E2E 갱신: 기존 정렬·필터·빈 결과 테스트가 새 마크업에서 통과하도록 선택자 수정(행은 `role="row"`). 새 단언: 추적표 표의 `aria-rowcount`가 필터 전 `3`, 검색 "응답" 후 `2`.
- [ ] **Step 5:** 검증 명령 전부 PASS.
- [ ] **Step 6: 커밋** — `feat(ui): trace table on DataGrid, dashboard sections for charts and work`

### Task 4: 현황 차트

**Files:**
- Create: `src/components/ui/chart.tsx`(`npx shadcn@latest add chart`), `src/components/dashboard/charts/chart-card.tsx`, `status-donut.tsx`, `layer-bar.tsx`, `activity-line.tsx`, `activity-section.tsx`(server, Suspense 안), `charts-section.tsx`
- Modify: `src/components/shared/ui/index.ts`, `src/components/dashboard/status-labels.ts`, `src/app/globals.css`(필요 시 차트 토큰), `dashboard-content.tsx`, `e2e/dashboard.spec.ts`

**Interfaces:**
- Consumes: Task 1 `ChartData`, `ActivityResult`, `loadActivity`; Task 3 `DashboardSections.charts`.
- Produces: `STATUS_LABEL: Record<string, StatusLabel>`(키: `draft, in-review, approved, changes-requested, todo, in-progress, review, testing, done, open, closed, ready, passed, failed, none`), `LAYER_LABEL: Record<string, string>`(`frontend: "Frontend", bff: "BFF", backend: "Backend", db: "DB", infra: "Infra", unassigned: "미지정"`). Task 5가 `STATUS_LABEL`을 쓴다.

- [ ] **Step 1:** `STATUS_LABEL` 라벨·톤: 작성 중(draft, neutral) · 검토 중(in-review, warning) · 승인(approved, success) · 수정 요청(changes-requested, danger) · 할 일(todo, neutral) · 진행 중(in-progress, info) · 리뷰(review, warning) · 테스트 중(testing, warning) · 완료(done, success) · 열림(open, warning) · 닫힘(closed, success) · 준비(ready, warning) · 통과(passed, success) · 실패(failed, danger) · 상태 없음(none, neutral). `StatusBadge`에 `info` 톤이 없으면 추가(`--chart-2` 기반, 대비 4.5:1 이상을 라이트·다크에서 확인).
- [ ] **Step 2:** `ChartCard({ title, summary, table: { head: string[]; rows: (string | number)[][] }, children, state?: "ok" | "empty" | "error", note?: string })`: 제목(h3), 요약 텍스트, 차트 영역 `role="img" aria-label={summary}`, `표로 보기` 토글(`aria-expanded`) → `<table>`. `state="empty"` → `StateMessage` "표시할 데이터가 없습니다", `"error"` → "변경 추이를 불러오지 못했습니다".
- [ ] **Step 3:** 차트 5개(스펙 CG-2~6), 요약 문구:
  - 요구사항 승인 상태: `요구사항 {n}건 중 승인 {approved}건`
  - Task 상태: `Task {n}건 중 완료 {done}건`
  - 테스트 결과: `테스트 {n}건 중 통과 {passed}건 · 실패 {failed}건`
  - 레이어별 Task 진행: `레이어 {k}개 · Task {n}건`
  - 문서 변경 추이: `최근 30일 docs/ 커밋 {total}건`, 잘림이면 note `최근 300건까지만 집계, {from}부터 표시`
  - 도넛: 0건 계열 생략, 범례에 라벨 + 값. 표: `상태 | 건수`. 막대 표: `레이어 | {상태 라벨…}`. 라인 표: `날짜 | 커밋`.
  - 배치: 도넛 3개 `lg:grid-cols-3 md:grid-cols-2`, 막대·라인 `lg:grid-cols-2`, 좁은 화면 1열.
- [ ] **Step 4:** 추이: `dashboard-content.tsx`에서 `<Suspense fallback={차트 카드 모양 Skeleton}><ActivitySection owner repo branch={result.repo.defaultBranch} /></Suspense>`를 `charts` 트리에 넣는다. `ActivitySection`은 `withVcs((vcs) => loadActivity(...))`.
- [ ] **Step 5:** E2E mock에 `GET /repos/{o}/{r}/commits` 추가(acme/app: 오늘 1·어제 2·10일 전 1·40일 전 1 → 창 안 4건, `now` 기준으로 동적 생성, `commit.committer.date` ISO), `POST /__mock/commits-fail` 토글(500 응답, `reset`이 해제). E2E: 차트 5개 제목 보임, 요구사항 도넛 요약 `요구사항 2건 중 승인 1건`, `표로 보기` → 표에 `승인`·`1`, 추이 요약 `최근 30일 docs/ 커밋 4건`, `commits-fail` → `변경 추이를 불러오지 못했습니다` 보이고 추적표 정상.
- [ ] **Step 6:** 검증 명령 전부 PASS.
- [ ] **Step 7: 커밋** — `feat(ui): status distribution and docs activity charts`

### Task 5: 작업 목록 섹션

**Files:**
- Create: `src/components/dashboard/work-explorer.tsx`(client)
- Modify: `src/lib/pm/work.ts`(필터·비교 함수 + 테스트), `dashboard-content.tsx`, `e2e/mock-github/fixtures.ts`, `e2e/dashboard.spec.ts`

**Interfaces:**
- Consumes: Task 1 `WorkItemView`, `WORK_STATUS_ORDER`; Task 2 `DataGrid`; Task 4 `STATUS_LABEL`.
- Produces:
```ts
export interface WorkFilter { query: string; type: "all" | WorkType; status: "all" | "none" | (typeof WORK_STATUS_ORDER)[number] }
export const EMPTY_WORK_FILTER: WorkFilter;
export function filterWork(items: WorkItemView[], f: WorkFilter): WorkItemView[]; // query: id·title·assignee 대소문자 무시
export function compareWorkStatus(a: string | null, b: string | null): number;    // WORK_STATUS_ORDER 순, 목록 밖·null은 마지막
export function compareWorkType(a: WorkType, b: WorkType): number;                // epic, story, task, ops-task, bug
export function WorkExplorer(props: { items: WorkItemView[] }): JSX.Element;
```

- [ ] **Step 1: 실패하는 테스트** — `filterWork`(담당자 검색, 유형·상태·"none" 필터), `compareWorkStatus`, `compareWorkType`.
- [ ] **Step 2:** FAIL 확인 → 구현.
- [ ] **Step 3:** `WorkExplorer`: 검색(`aria-label="작업 검색"`), 유형 Select(`유형: 전체` …), 상태 Select(`상태: 전체` …), 건수 `{total}건 중 {shown}건`, `DataGrid`(gridId `work`) 열: 작업(고정, ID 굵게 + 제목, 정렬) · 유형(정렬, 한국어 `Epic/Story/Task/OPS/BUG`) · 상태(정렬, `StatusBadge`, null이면 상태 없음) · 담당자(`@login` 또는 `-`) · 레이어(`LAYER_LABEL` 또는 `-`) · Epic · Story · 요구사항(수). 빈 상태 `작업 문서가 없습니다`, 필터 0건 `조건에 맞는 작업이 없습니다` + `필터 초기화`.
- [ ] **Step 4:** fixture: TASK-001에 `x-pm-layer: frontend`, `x-pm-assignee: bob`, TASK-002에 `x-pm-layer: backend`, `x-pm-assignee: alice`; `docs/epics/EPIC-001/STORY-001/BUG-001-redirect.md`(`type: bug`, `x-pm-status: open`, `x-pm-assignee: bob`) 추가. (기존 요약 수치는 Task 수만 세므로 변하지 않아야 함 — 바뀌면 원인 확인.) E2E: `#work`에 5행(EPIC-001, STORY-001, TASK-001, TASK-002, BUG-001), 검색 `bob` → 2건(`5건 중 2건`), 상태 `열림` → BUG-001만, TASK-001 행 Epic `EPIC-001` · Story `STORY-001`, 섹션 내비 `작업 5`.
- [ ] **Step 5:** 검증 명령 전부 PASS.
- [ ] **Step 6: 커밋** — `feat(ui): work items grid with epic and story columns`

### Task 6: 대량·열 순서·차트 E2E와 스크린샷

**Files:**
- Modify: `e2e/mock-github/fixtures.ts`(생성 함수), `e2e/mock-github/server.ts`, `e2e/dashboard.spec.ts`(또는 새 `e2e/grid.spec.ts` — 같은 `./helpers`의 `test` 사용), `e2e/helpers.ts`(필요 시)
- Replace: 저장소 루트 `docs/e2e-test/*.png`

- [ ] **Step 1:** mock `acme/large`: `FR-0001`~`FR-2000`(`docs/requirements/FR-0001.md` …, 상태 순환), `TASK-0001`~`TASK-5000`(10개 Epic × 각 5 Story 폴더에 분산, 상태·레이어·담당자 순환, 각 Task는 FR 1개 링크), commits 350건(최근 30일 분산, 100건 페이지 + `Link` 헤더) → 잘림. `/user/repos`에 포함. 생성은 서버 시작 시 1회.
- [ ] **Step 2:** 시나리오(이름 = 스크린샷 파일명, 기존 01~16 유지):
  - `17-charts`: `#charts` 요소 스크린샷, 다섯 차트 제목 보임.
  - `18-charts-table`: 요구사항 차트 `표로 보기` → `aria-expanded="true"` + 표 값.
  - `19-charts-dark`: 다크 모드 `#charts` 스크린샷.
  - `20-activity-error`: `commits-fail` → 오류 문구, 추적표 행 보임.
  - `21-large-virtualized`(timeout 60s): `acme/large` 추적표 `aria-rowcount="2001"`, DOM `tbody tr` < 100, 스크롤 영역 포커스 → `End` 키(또는 scrollTop 최대) → `FR-2000` 보임; 작업 그리드 `aria-rowcount="5061"`(Task 5000 + Epic 10 + Story 50 + 헤더 1), 마지막 Task ID 도달. 추이 note `최근 300건까지만 집계` 보임.
  - `22-column-reorder`: 추적표 `열 이동: 승인` 손잡이 포커스 → Space, ArrowLeft, Space → 헤더 순서에서 승인이 유형 앞 → 새로고침 후 유지 → `열 순서 초기화` → 원래 순서, 버튼 disabled.
  - `23-work-grid`: `#work` 스크린샷(Task 5에서 단언한 내용 재사용 가능).
  - 모든 테스트 콘솔 가드 유지(하이드레이션 경고 0건), 320px 시나리오(기존 15)에서 차트·작업 섹션 포함해 `scrollWidth <= 320`.
- [ ] **Step 3:** `npm run test:e2e` PASS. 스크린샷 17·19·21(또는 23)을 열어 한글·차트 색·다크 모드 렌더 확인. 03(대시보드 전체)도 새 배치로 갱신됐는지 확인.
- [ ] **Step 4: 커밋** — `test(e2e): charts, virtualized large repo, column reorder; refresh screenshots`
