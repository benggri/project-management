# UI 개선 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 읽기 전용 대시보드·저장소 목록·로그인 화면을 프로젝트 관리 대시보드 베스트 프랙티스(파이프라인/주의 카드, 검색·필터·정렬 표, 아이콘+텍스트 상태, 다크 모드, 스켈레톤, 접근성)에 맞춰 개선한다.

**Architecture:** 화면 로직(뷰 모델 변환·필터·정렬·주의 수치)은 `src/lib/pm/view.ts`의 순수 함수로 두고 vitest로 검증한다. 서버 컴포넌트가 뷰 모델을 만들어 클라이언트 컴포넌트(표 탐색기, 저장소 검색)에 직렬화 가능한 값만 넘긴다. 화면은 Playwright E2E로 검증하고 스크린샷을 남긴다.

**Tech Stack:** Next.js 16.5 (App Router, cacheComponents), React 19.3, shadcn 4.24 (base-nova, `@base-ui/react`), Tailwind 4.3, lucide-react, next-themes(신규), vitest 5, Playwright.

**Spec:** `docs/requirements/2026-12-17/02/UI.md` (상위: `docs/requirements/2026-12-17/01/INIT.md`)

모든 경로는 `application/project-management/` 기준이다.

## Global Constraints

- `app/`, `components/`는 shadcn을 `@/components/shared/ui` Facade로만 import한다(ESLint 강제). 새 shadcn 컴포넌트는 `npx shadcn@latest add <name>`로 추가하고 Facade에 re-export한다.
- 화면당 저장소 API 호출 수를 늘리지 않는다(NFR-2). 검색·필터·정렬은 클라이언트에서 받은 데이터로 처리한다.
- 화면·도메인 코드에 GitHub 전용 개념을 넣지 않는다(NFR-6). 로그인 버튼 문구 "GitHub로 로그인"은 예외로 유지한다.
- 클라이언트 컴포넌트에는 토큰·문서 본문·`ParsedDoc`을 넘기지 않는다. `TraceView`, `RepoSummary` 같은 평범한 값만 넘긴다.
- 상태는 아이콘 + 한국어 텍스트 + 색으로 표시한다. 화면에서 이모지(✅⏳❌✔✖)를 쓰지 않는다. 상태 문구는 UI.md §3.2 표를 그대로 쓴다.
- 합산 진행률 %를 표시하지 않는다. 분모 0은 `해당 없음`, 태그 확인 실패는 `확인 불가`.
- `cacheComponents: true`: 동적 API는 `<Suspense>` 안, 쿠키 변경은 Route Handler에서만, route segment `dynamic` 설정 금지.
- 커밋은 명시한 경로만 stage, Co-authored-by 금지. `.env.local`은 읽지도 커밋하지도 않는다.
- 각 Task 종료 조건: `npm test && npm run lint && npm run build && npm run test:e2e` 모두 통과. 화면 문구가 바뀌면 해당 E2E 단언을 같은 Task에서 고친다.

## Review Focus

- ID나 제목이 없는 FR/NFR 문서 → 행이 경로로 표시되고 검색도 경로로 된다 (Task 1 `toTraceViews`/`filterTraces` 테스트).
- 필터 결과 0건 → "검색 결과 없음" + 필터 초기화가 보이고, "FR/NFR 문서가 없습니다"와 구분된다 (Task 1 `isFilterActive` 테스트, Task 3 E2E).
- 분모 0 → `해당 없음`, 정렬 시 분모 0 행은 방향과 상관없이 마지막 (Task 1 `sortTraces` 테스트).
- 경고 10건 초과 → 기본 접힘이지만 건수와 잘림(truncated) 안내는 보인다 (Task 1 `warningsDefaultOpen` 테스트, Task 3 구현).
- 서버/클라이언트 렌더 차이(테마, 조회 시각) → 하이드레이션 경고 없음. 조회 시각은 클라이언트에서 사용자 로캘로 포맷하고, `<html suppressHydrationWarning>`은 next-themes 방식대로 둔다 (Task 2·3, E2E에서 콘솔 error 0건 확인 — Task 5).

---

### Task 1: 화면용 뷰 모델과 조회 정보

**Files:**
- Create: `src/lib/pm/view.ts`
- Modify: `src/lib/pm/load-dashboard.ts` (ok 결과에 `commitSha`, `fetchedAt` 추가)
- Test: `tests/lib/pm/view.test.ts`, `tests/lib/pm/load-dashboard.test.ts`

**Interfaces:**
- Consumes: `TraceRow`, `Summary` from `@/lib/pm/graph`; `DocsSnapshot.commitSha`.
- Produces:
  ```ts
  export type TagState = "found" | "missing" | "unknown";
  export interface TraceView {
    key: string;                 // requirement.path
    id: string | null;
    title: string;               // 제목이 없으면 ""
    path: string;
    kind: "fr" | "nfr";
    approved: boolean;
    req: string | null;          // 상위 REQ id ?? path
    tasks: { done: number; total: number };
    tests: { passed: number; failed: number; total: number };
    releases: { id: string; tag: string | null; tagState: TagState | null }[]; // tag 없으면 tagState null
  }
  export interface TraceFilter { query: string; kind: "all" | "fr" | "nfr"; approval: "all" | "approved" | "pending"; failedOnly: boolean }
  export const EMPTY_FILTER: TraceFilter;
  export type SortKey = "id" | "tasks" | "tests";
  export type SortDir = "asc" | "desc";
  export function toTraceViews(rows: TraceRow[]): TraceView[];
  export function filterTraces(views: TraceView[], f: TraceFilter): TraceView[];
  export function sortTraces(views: TraceView[], key: SortKey, dir: SortDir): TraceView[]; // 새 배열
  export function isFilterActive(f: TraceFilter): boolean;
  export interface Attention { pendingApproval: number; failedTests: number; warnings: number }
  export function attention(summary: Summary, views: TraceView[], warningCount: number, truncated: boolean): Attention;
  export function warningsDefaultOpen(count: number): boolean; // count <= 10
  ```
  `DashboardResult` ok 변형에 `commitSha: string | null; fetchedAt: string /* ISO 8601 */` 추가.

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/lib/pm/view.test.ts`)
  - `toTraceViews`: FR 행 → `kind "fr"`, NFR → `"nfr"`; id/제목 없는 문서는 `id null`, `title ""`, `path` 유지; tagExists `true/false/null` → `found/missing/unknown`, tag null → tagState null.
  - `filterTraces`: query `"로그인"`이 제목 매치, `"fr-001"`(소문자)이 ID `FR-001` 매치, `"broken"`이 경로 매치; `kind "nfr"`; `approval "pending"`은 미승인만; `failedOnly`는 `tests.failed > 0`만; 조건은 AND.
  - `sortTraces`: id 오름차순에서 `FR-2` < `FR-10`(숫자 인식), id null은 path로 비교; `tasks` 정렬은 done/total 비율, total 0 행은 asc·desc 모두 마지막; 원본 배열 불변.
  - `isFilterActive(EMPTY_FILTER) === false`, query `"  "`(공백만)도 false.
  - `attention`: pendingApproval = `fr + nfr − approved`(음수면 0), failedTests = Σ`tests.failed`, warnings = `warningCount + (truncated ? 1 : 0)`.
  - `warningsDefaultOpen(10) === true`, `(11) === false`.
  - `load-dashboard.test.ts`: ok 결과의 `commitSha`가 스냅샷 값, `fetchedAt`이 `Date.parse` 가능한 ISO 문자열.
- [ ] **Step 2: 실행해서 실패 확인** — `npx vitest run tests/lib/pm/view.test.ts tests/lib/pm/load-dashboard.test.ts` → FAIL (모듈 없음 / 필드 없음).
- [ ] **Step 3: 구현** — ID 비교는 `localeCompare(b, "ko", { numeric: true })`. query는 `trim().toLowerCase()` 후 id·title·path에 `includes`.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 그리고 `npm test`.
- [ ] **Step 5: 커밋** — `feat(pm): trace view model, filters, sorting, attention counts`

### Task 2: 디자인 기반 — 테마, 토큰, 공용 컴포넌트, 앱 셸

**Files:**
- Modify: `package.json` (next-themes), `src/app/globals.css` (토큰), `src/app/layout.tsx`, `src/components/shared/ui/index.ts`, `src/components/dashboard/app-header.tsx`
- Create: `src/components/ui/*` (shadcn add: `input checkbox skeleton select collapsible dropdown-menu separator`), `src/components/theme/theme-provider.tsx`, `src/components/theme/theme-toggle.tsx`, `src/components/shared/status-badge.tsx`, `src/components/shared/progress-meter.tsx`, `src/components/shared/state-message.tsx`

**Interfaces:**
- Produces:
  ```tsx
  export type Tone = "success" | "warning" | "danger" | "neutral";
  export function StatusBadge(props: { tone: Tone; icon: LucideIcon; children: React.ReactNode }): JSX.Element; // 아이콘 aria-hidden, 텍스트가 접근 가능한 이름
  export function ProgressMeter(props: { value: number; max: number; label: string }): JSX.Element; // max 0이면 "해당 없음" 텍스트만, 아니면 "value/max" + role="meter" 막대(aria-valuenow/min/max, aria-label=label)
  export function StateMessage(props: { icon: LucideIcon; title: string; description: React.ReactNode; tone?: Tone; action?: React.ReactNode }): JSX.Element; // 빈/오류/권한 화면 공용
  export function ThemeToggle(): JSX.Element; // "use client", 드롭다운 라이트/다크/시스템, 버튼 aria-label "테마 전환"
  export async function AppHeader(props: { repo?: { owner: string; name: string; fullName: string } }): Promise<JSX.Element>;
  ```
- 토큰: `globals.css`의 `:root`/`.dark`에 `--success`, `--success-foreground`, `--warning`, `--warning-foreground`를 정의하고 `@theme inline`에 `--color-success*`, `--color-warning*` 추가. 배지 텍스트 대비 4.5:1 이상(배경은 연한 톤, 텍스트는 진한 톤).

- [ ] **Step 1:** `npm i next-themes` 와 `npx shadcn@latest add input checkbox skeleton select collapsible dropdown-menu separator`. Facade에 export 추가. `npm test`(lint 규칙 테스트 포함) PASS 확인.
- [ ] **Step 2:** 토큰 + `ThemeProvider`(`attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`) + `layout.tsx`: `<html lang="ko" suppressHydrationWarning>`, body 맨 앞 "본문으로 건너뛰기" 링크(`href="#main"`, 포커스 시에만 보임). 각 페이지의 `<main>`에 `id="main"`.
- [ ] **Step 3:** `StatusBadge`, `ProgressMeter`, `StateMessage`, `ThemeToggle` 구현.
- [ ] **Step 4:** `AppHeader` 개편: `<header>` 안에 제품명(→`/repos` 링크), `repo`가 있으면 `<nav aria-label="경로">` 브레드크럼 `저장소 / {fullName}`(저장소 → `/repos`), 오른쪽에 ThemeToggle, 아바타 없는 `@login`, 로그아웃 버튼. 대시보드 페이지는 `params`로 받은 owner/repo를 넘긴다(헤더는 별도 `<Suspense>` 유지).
- [ ] **Step 5:** `npm test && npm run lint && npm run build && npm run test:e2e` PASS(문구가 바뀐 단언 수정).
- [ ] **Step 6: 커밋** — `feat(ui): theme, semantic status tokens, shared status/progress/state components, app header`

### Task 3: 대시보드 화면

**Files:**
- Modify: `src/components/dashboard/dashboard-content.tsx`, `warnings-panel.tsx`, `members-panel.tsx`, `src/app/repos/[owner]/[repo]/page.tsx`
- Create: `src/components/dashboard/repo-meta.tsx`, `pipeline-cards.tsx`, `trace-explorer.tsx` (client), `section-nav.tsx`, `dashboard-skeleton.tsx`, `local-time.tsx` (client), `status-labels.ts`
- Delete: `src/components/dashboard/summary-bar.tsx`, `trace-table.tsx` (trace-explorer로 대체)

**Interfaces:**
- Consumes: Task 1 전부, Task 2 `StatusBadge`/`ProgressMeter`/`StateMessage`/Facade.
- Produces: `TraceExplorer({ views: TraceView[]; attention: Attention })` — 주의 카드 + 필터 바 + 표를 한 클라이언트 상태로 묶는다. `status-labels.ts`는 UI.md §3.2 표를 `{ label, tone, icon }` 맵으로 정의(승인/검토 중/실패 n/태그 확인/태그 없음/확인 불가/활성/역할 지정 필요/접근 불가).

- [ ] **Step 1:** `RepoMeta`: `{fullName}` 제목(h1) 아래 `비공개|공개 · {defaultBranch} · 커밋 {sha 7자리} · <LocalTime iso={fetchedAt}/> 조회`. commitSha null이면 커밋 항목 생략. `LocalTime`은 마운트 후 `toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})`, 그 전에는 `<time dateTime>`만 렌더.
- [ ] **Step 2:** `PipelineCards`: 6개 카드 REQ `{req}` / 요구사항 `FR {fr} · NFR {nfr}` / 승인 `{approved}/{fr+nfr}` / Task `{tasks}` / 테스트 `{passed}/{total} 통과`(total 0이면 `해당 없음`) / 배포 `{released}`(보조 문구 "released 상태 RELEASE"). 카드 사이 `ChevronRight`(aria-hidden), `<ol aria-label="진행 단계">`. 좁은 화면은 2열→3열→6열 grid.
- [ ] **Step 3:** `TraceExplorer`:
  - 주의 카드 3개(버튼): 승인 대기(Clock, warning) → `approval:"pending"` 적용 후 `#trace`로 스크롤; 실패 테스트(CircleX, danger) → `failedOnly:true`; 경고(TriangleAlert) → `#warnings` 링크. 값 0이면 neutral 톤.
  - 필터 바: 검색 Input(`aria-label="요구사항 검색"`, placeholder "ID·제목·경로 검색"), Select 유형(전체/FR/NFR), Select 승인(전체/승인/검토 중), Checkbox "실패 테스트만", 결과 `{shown}건 / 전체 {total}건`, 활성 시 "필터 초기화" 버튼.
  - 표 열: 요구사항(ID 굵게 + 제목, 둘 다 없으면 path) · 유형 · 승인(StatusBadge) · 상위 REQ · Task(ProgressMeter label "Task 진행") · 테스트(ProgressMeter label "테스트 통과" + 실패 시 `실패 n` 배지) · 배포(RELEASE id, tag, 태그 배지). 요구사항/Task/테스트 헤더는 정렬 버튼 + `aria-sort`(`ascending|descending|none`), 같은 키 재클릭 시 방향 전환.
  - 빈 상태: views 0 → `StateMessage` "FR/NFR 문서가 없습니다"; 필터 후 0 → "조건에 맞는 요구사항이 없습니다" + 필터 초기화 버튼.
  - 표는 `overflow-x-auto` 래퍼 안, `<section id="trace" aria-labelledby>`.
- [ ] **Step 4:** `SectionNav`: `<nav aria-label="섹션">` 추적표·경고(건수)·멤버(인원) 앵커, `sticky top-0` + 배경, 섹션에 `scroll-mt-*`.
- [ ] **Step 5:** `WarningsPanel`: `<section id="warnings">`, 경고 0이고 truncated 아님 → "경고 없음" 한 줄(StatusBadge success). 아니면 Collapsible(트리거 "경고 {n}건", 기본 `warningsDefaultOpen(n)`), truncated 안내는 Collapsible 밖 상단에 warning Alert로 항상 표시, 항목은 `<code>` 경로 + 메시지 목록.
- [ ] **Step 6:** `MembersPanel`: `<section id="members">`, 요약 `{n}명 · 활성 a · 역할 지정 필요 r · 접근 불가 x`(0인 항목 생략), 열: 멤버(Avatar+login) · 역할(Badge 여러 개, 없으면 "-") · 레이어 · 권한 · 상태(StatusBadge). members null이면 섹션에 "멤버 정보를 불러올 수 없습니다" StateMessage.
- [ ] **Step 7:** `DashboardContent` 조립: RepoMeta → PipelineCards → TraceExplorer → Separator → SectionNav는 PipelineCards 다음(주의 카드보다 아래, 표 위) → Warnings → Members. no-access/forbidden/empty를 `StateMessage`(Lock/ShieldX/FolderOpen 아이콘) + "저장소 목록으로" 버튼으로 교체(기존 제목 문구 유지). `DashboardSkeleton`(카드 6개 + 표 5행, `aria-busy="true"`, sr-only "불러오는 중")을 page의 Suspense fallback으로.
- [ ] **Step 8:** E2E 단언 갱신(FR-001 행: "승인", "1/2", "실패 1", "v1.2.0", "태그 확인"), `npm test && npm run lint && npm run build && npm run test:e2e` PASS.
- [ ] **Step 9: 커밋** — `feat(ui): dashboard pipeline, attention cards, trace explorer, warnings and members panels`

### Task 4: 저장소 목록·로그인·오류 화면

**Files:**
- Modify: `src/components/dashboard/repo-list.tsx`, `src/app/repos/page.tsx`, `src/app/login/page.tsx`, `src/app/repos/error.tsx`
- Create: `src/components/dashboard/repo-table.tsx` (client), `src/components/dashboard/repo-list-skeleton.tsx`

**Interfaces:**
- Consumes: Task 2 컴포넌트, `RepoSummary` from `@/lib/vcs`.
- Produces: `RepoTable({ repos: RepoSummary[] })`.

- [ ] **Step 1:** `/repos`: 제목 "저장소" + 설명 "docs/ 폴더로 관리할 저장소를 선택하세요." `RepoList`(서버)가 `RepoTable`에 넘김. `RepoTable`: 검색 Input(`aria-label="저장소 검색"`, fullName 대소문자 무시), 열: 저장소(링크, 굵게) · 공개 여부(Lock/Globe 아이콘 + 비공개/공개) · 권한(Badge `read|write|admin`), 건수 표시. 0개 → StateMessage "접근 가능한 저장소가 없습니다"; 검색 0 → "검색 결과가 없습니다". Suspense fallback은 `RepoListSkeleton`(6행).
- [ ] **Step 2:** 로그인: 화면 가운데 카드, 아이콘(LayoutDashboard) + 제목 "프로젝트 관리 대시보드" + 설명 "저장소의 docs/ 문서로 요구사항부터 배포까지 진행 상황을 확인합니다." + 오류 Alert(기존 문구) + 버튼 "GitHub로 로그인" + 하단 작은 안내 "저장소 읽기 권한만 사용합니다."
- [ ] **Step 3:** `repos/error.tsx`: `StateMessage`(TriangleAlert, danger) "화면을 불러오지 못했습니다" + "다시 시도"(reset) + "저장소 목록으로" 버튼.
- [ ] **Step 4:** E2E 단언 갱신, 전체 검증 명령 PASS.
- [ ] **Step 5: 커밋** — `feat(ui): repository list search, login and error screens`

### Task 5: E2E 시나리오 확장과 스크린샷

**Files:**
- Modify: `e2e/dashboard.spec.ts`, `e2e/helpers.ts`, `e2e/mock-github/*` (필요 시 fixture 추가)
- Replace: `docs/e2e-test/*.png` (저장소 루트)

- [ ] **Step 1:** 기존 9개 시나리오 유지(스크린샷 이름 유지) + 추가:
  - `10-trace-search`: 검색 "응답" → NFR-001만 보이고 "1건 / 전체 2건".
  - `11-trace-filter-failed`: "실패 테스트" 주의 카드 클릭 → FR-001만, "필터 초기화" 보임 → 클릭 시 2건.
  - `12-trace-no-results`: 검색 "없는값" → "조건에 맞는 요구사항이 없습니다".
  - `13-trace-sort`: Task 헤더 정렬 버튼 클릭 → `aria-sort="ascending"`.
  - `14-dashboard-dark`: 테마 전환 → 다크 → `html.dark` 확인 후 스크린샷.
  - `15-dashboard-mobile`: viewport 375×812, 가로 스크롤은 표 래퍼에만(`document.documentElement.scrollWidth <= 375`).
  - `16-repos-search`: 검색 "empty" → acme/empty만.
  - 모든 테스트에서 `page.on("console")` error/hydration 경고 0건 단언(헬퍼).
- [ ] **Step 2:** `npm run test:e2e` PASS, 스크린샷 16장 생성. 2~3장을 열어 한글·아이콘·다크 모드가 실제로 렌더됐는지 확인.
- [ ] **Step 3: 커밋** — `test(e2e): cover search, filters, sort, dark mode, mobile; refresh screenshots`
