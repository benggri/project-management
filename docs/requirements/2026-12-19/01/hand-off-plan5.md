# Plan 5 인계 문서 — 문서 삭제·이동(`superseded_by`)과 남은 항목

> 새 세션에서 다음 계획을 바로 시작할 수 있도록 현재 상태, 후보 범위, 규칙, 열린 질문을 정리한다.
> 작성: 2026-12-19. 기준 커밋: `2340ed4` (main, origin에 push됨). Plan 4(4a·4b)와 UI 디자인 개선을 마친 직후.

## 0. 새 세션에서 이렇게 시작한다

새 세션의 첫 메시지 예시:

```
/superpowers:brainstorming @benggri/project-management/docs/requirements/2026-12-19/01/hand-off-plan5.md
이 인계 문서대로 Plan 5를 시작해주세요.
```

진행 순서는 Plan 2·3·4와 같다.

1. **brainstorming**
   - 이 문서와 §1의 문서를 읽는다.
   - §5의 열린 질문을 사용자와 정리한다. **첫 질문은 Plan 5의 범위(§5-1)**다.
   - 새 요구사항 문서를 만든다. 예: `docs/requirements/2026-12-19/01/LIFECYCLE.md`. 근거는 INIT §4.1(OKF "폐기·이동한 문서는 삭제하지 않고 `superseded_by`로 대체 문서를 가리킨다"), WRITE §2.1, APP §2.1이다.
   - 요구사항 문서는 builder-check subagent의 검토와 사용자 승인을 받은 뒤 커밋한다.
2. **writing-plans**
   - 계획은 `docs/superpowers/plans/2026-12-19-<name>.md`에 쓴다.
   - 형식은 `docs/superpowers/plans/2026-12-18-app-4b.md`를 따른다(Global Constraints, Review Focus, Interfaces 블록, `### Task N:` 제목).
   - SDD 스크립트 `task-brief`는 `### Task N` 제목만 인식한다. UI 계획처럼 `- [ ] **T1:**` 형식으로 쓰면 브리프를 손으로 뽑아야 한다.
3. **실행**: 사용자는 2a~4b와 UI 개선에서 모두 **Subagent-driven**을 골랐다. 같은 방식으로 진행하되 다시 확인한다. §6의 운영 메모를 참고한다.
4. **마무리**
   - Playwright E2E와 스크린샷을 갱신한다.
   - 최종 리뷰에서 나온 **사소한 이슈까지 모두 수정**한다. 이번 계획의 일을 다음 단계로 넘기지 않는다(사용자가 여러 번 강조).
   - 사용자에게 **한국어로** 짧게 보고한다. "제가 정한 사항(Ruling)" 목록을 비용과 함께 보여주고, push 전에 묻는다.

## 1. 먼저 읽을 문서

| 문서 | 이유 |
|---|---|
| `docs/requirements/2026-12-17/01/INIT.md` | OKF 연결 규칙(§4.1: `superseded_by`, 삭제 대신 대체), 역할 매트릭스(§2.1), 문서 유형 |
| `docs/requirements/2026-12-17/04/WRITE.md` | §2.1에서 "문서 삭제·이동 UI"를 넘긴 근거. §4 쓰기 기반(오류, 충돌, 보호 브랜치, 중간 실패) |
| `docs/requirements/2026-12-18/02/WORK.md` | Plan 3 요구사항. 직접 커밋 대상과 `pm:` PR 대상의 구분, 상태 전이 |
| `docs/requirements/2026-12-18/03/APP.md` | Plan 4 요구사항. §2.1 제외, §6 대리 작성(새 쓰기 기능이 대리 경로를 탈지 판단할 때 기준) |
| `docs/requirements/2026-12-17/02/UI.md` | UI 규칙. **토큰 값은 UI 디자인 개선 후 `globals.css`가 최신이다**(§2 참고) |
| `docs/superpowers/plans/2026-12-18-ui-design.md` | UI 디자인 리뷰와 토큰·컴포넌트 규칙(Part 2). 새 화면은 이 규칙을 따른다 |
| `docs/superpowers/plans/2026-12-18-app-4b.md` | 가장 최근 기능 계획 형식 |
| `.claude/skills/apple-design/SKILL.md` | 사용자가 UI 작업에 쓰라고 지정한 디자인 스킬. 새 화면을 설계할 때 참고한다(`.claude/`는 untracked이며 커밋하지 않는다) |

## 2. 현재 상태 (Plan 1 ~ **Plan 4b + UI 디자인 개선 완료**)

- **앱 위치**: `application/project-management`. `npm run dev`로 :3001에서 띄운다.
  - worktree 없이 main에서 직접 작업한다(사용자 지시).
  - Next 16 API는 `node_modules/next/dist/docs/`에서 확인한다.
- **테스트**: 모두 통과한다.
  - vitest 794개, lint, `tsc --noEmit`, build
  - Playwright E2E 115개
    - `oauth` 프로젝트(:3100): `dashboard` 27, `write` 17, `write-2b` 16, `work-3a` 23, `work-3b` 15
    - `app` 프로젝트(:3101): `app-4a` 11, `app-4b` 6
  - 스크린샷은 `docs/e2e-test/01~82`와 `15-dashboard-tablet-768`. **다음 번호는 83이다.**
- **인증 모드**(Plan 4)
  - `GITHUB_APP_ID`가 있으면 GitHub App 모드, 없으면 OAuth App 모드(`.env.example` 참고: `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`).
  - App 모드: 사용자 액세스 토큰(UAT)을 proxy에서 미리 갱신하고, 401이면 보조로 갱신한다. 동시 갱신은 single-flight로 모은다. 저장소 목록은 installations 기반이다.
  - 대리 작성: App 모드에서 `request.create`·`request.edit`이고, 역할이 client·business-unit이며, GitHub 권한이 정확히 `read`이고, 멤버 정보가 확인된 경우에만 설치 토큰으로 `pm:` PR을 만든다(`can()`이 `via: "user" | "service"`를 돌려준다).
    - 커밋에 `Co-authored-by` 트레일러를 넣고, PR 본문 **마지막 문단**에 `작성자: @{login} (GitHub App 대리 작성)`을 쓴다.
    - 작성자 줄은 마지막 문단만 읽어 위조를 막는다.
  - 설치 토큰은 JWT(RS256, `node:crypto`)로 발급하고 저장소 하나로 좁히며, 캐시하지 않는다. 비밀키는 환경변수로만 받는다.
  - 관련 코드: `src/lib/vcs/github/app.ts`, `installations.ts`, `src/lib/write/requests.ts`, `edit.ts`, `result.ts`, `src/lib/pm/permissions.ts`, `src/proxy.ts`.
- **UI 디자인 개선**(apple-design 스킬, 2026-12-18)
  - 토큰: 중립색 hue 265, 강조색 하나(`--primary`/`--ring`/`--chart-1`), 필드 테두리 `--input`의 대비는 3:1 이상이다. 타입 토큰 `text-title`, `text-section`이 있다.
  - 포커스: `focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background`. 링크는 `outline-2 outline-offset-2 outline-ring`.
  - 공통 스타일: native select는 `src/components/shared/field-styles.ts`의 `nativeSelectClass`를 쓴다. 표의 가로 스크롤 그림자는 `scrollShadowClass`를 `Table`의 `containerClassName`에 넘긴다.
  - 카드는 `rounded-xl border bg-card p-4`, 문서 ID는 `font-mono text-[13px] font-medium tabular-nums`다.
  - 셸: 헤더(h-12)와 사이드바를 sticky로 고정했다. 모바일에서는 `메뉴` 줄(h-12)이 헤더 아래에 고정되고, 섹션 내비는 그 아래(`top-24`)에 붙는다.
  - 대시보드 진행 단계는 "추적 레일"(`pipeline-cards.tsx`, `hasProgress`)이다. 섹션 순서는 추적 레일 → 주의 카드 → 섹션 내비 → 내 할 일 → 추적표 → 작업 → 차트 → 경고 → 멤버다.
  - 모션 줄이기(`prefers-reduced-motion`)와 투명도 줄이기(`prefers-reduced-transparency`)에 대응한다. 대화상자 닫기 문구는 `닫기`, 반려 대화상자에는 `취소`가 있다.
- **OKF 문서 상태**: 앱 코드(`src`)에는 **`superseded_by`를 읽거나 쓰는 곳이 아직 없다.** 대시보드, 추적표, 상세 화면은 대체된 문서를 일반 문서처럼 보여준다.
- **쓰기 흐름**(`src/lib/write/`): `requests.ts`(REQ PR, 대리 경로 포함), `edit.ts`(REQ 수정), `split.ts`, `decide.ts`, `members.ts`, `skeleton.ts`, `repos.ts`, `direct.ts`(`commitOrPropose`), `board.ts`, `breakdown.ts`, `doc-edit.ts`, `tests.ts`, `bugs.ts`, `releases.ts`, `conversation.ts`, `comment.ts`. 공통 모듈은 `result.ts`, `assignment.ts`, `context.ts`, `revalidate.ts`, `review-rows.ts`다.
- **E2E mock**(`e2e/mock-github/`)
  - 기존 저장소·사용자(alice, bob, carol, dave, erin, frank)는 Plan 4 인계 문서 §2와 같다.
  - Plan 4에서 추가한 것: App 흐름(UAT 만료·refresh, `/user/installations`, 설치 토큰 발급과 JWT 검증, `ghs_` 토큰의 저장소 범위 제한, 봇 작성자), 저장소 `acme/app-proxy`, `mockControl`의 `token-lifetime`(`count` 옵션), 설치 관련 제어.

## 3. 반드시 지킬 규칙 (Plan 2~4와 같다)

- **대화**: 사용자에게는 **항상 한국어로**, 짧게 답한다.
- **Git**
  - 작성자는 `benggri <benggri@gmail.com>`이다(`git -c user.name=benggri -c user.email=benggri@gmail.com commit`).
  - 우리 커밋에는 **`Co-authored-by` 트레일러를 넣지 않는다.**
  - 경로를 명시해서 stage한다. `.claude/`와 `.superpowers/`는 stage하지 않는다.
  - push는 사용자에게 묻고 한다.
- **비밀 정보**: `application/project-management/.env.local`은 **읽지도, 커밋하지도 않는다.** App 비밀키와 설치 토큰은 서버 메모리에서만 쓴다.
- **아키텍처**
  - 호스팅 서비스 API는 서버에서만 호출한다.
  - 화면·도메인 코드는 `@/lib/vcs`만 import한다. shadcn 프리미티브는 `@/components/shared/ui`로만 import한다(둘 다 ESLint가 강제한다).
  - `lib/pm`은 `lib/write`를 import하지 않는다.
  - 저장소·조직 이름을 하드코딩하지 않는다.
  - 새 의존성은 추가하지 않는다(필요하면 사용자에게 묻는다). `server-only` 패키지는 없다.
- **데이터**
  - 앱 DB와 캐시 없이 매번 GitHub에서 읽는다.
  - 권한은 서버에서 같은 `can()`으로 다시 판단한다. 클라이언트 값은 서버에서 다시 검증한다.
- **OKF**: `type` 필수, 앱 필드는 `x-pm-` 접두어, 계층은 폴더로만 나타낸다. **모르는 키와 본문을 보존하고, 삭제 대신 `superseded_by`를 쓴다.**
- **Next 16**
  - `cacheComponents: true`라서 동적 데이터는 `<Suspense>` 안에 둔다. iron-session은 `connection()` 뒤에 연다.
  - 실패해도 입력이 남아야 하는 폼은 제어 상태로 만든다.
  - Server Action 시그니처는 `(_prev, form)`이다. 쓰기 후 `revalidatePath("/repos/[owner]/[repo]", "layout")`를 부른다.
- **UI**
  - 한국어 문구, 상태 토큰 색을 쓴다. 진행 중에는 `aria-busy`와 비활성화를 걸고, 낙관적 UI는 쓰지 않는다. 키보드와 스크린리더를 지원한다.
  - §2의 UI 디자인 규칙(포커스 링, 카드, mono ID, `nativeSelectClass`)을 따른다.
  - 사용자는 UI 작업에 **apple-design 스킬**을 쓰라고 했다.
- **중간 실패**: 이미 만든 것은 지우지 않고, 무엇까지 됐는지 링크와 함께 보여준다(WRITE §4.5).
- **E2E**
  - `npm run test:e2e`가 mock(:4010), oauth 앱(:3100), App 앱(:3101)을 빌드한 뒤 실행한다(workers=1).
  - 스크린샷은 내용이 실제로 바뀐 것만 커밋하고, 렌더링 잡음(조회 시각 등)은 `git checkout -- docs/e2e-test`로 되돌린다.
- **서식**: prettier 설정이 없다. 기존 스타일(폭 ~120)을 따르고, 기존 파일을 다시 포맷하지 않는다.

## 4. Plan 5 후보 범위

| 기능 | 근거 | 요약 |
|---|---|---|
| **문서 대체(이동·폐기)** | INIT §4.1, WRITE §2.1, APP §2.1 | 문서를 지우지 않고 `superseded_by`로 대체 문서를 가리킨다. 대체 문서를 새로 만들거나 기존 문서를 고른다 |
| 대체된 문서 읽기 | INIT §4.1 | 상세 화면에 "대체됨 → 새 문서" 안내를 보여준다. 대시보드, 추적표, 작업 표, 차트 집계에서 대체된 문서를 어떻게 다룰지 정한다(제외, 흐리게 표시, 필터) |
| 이동(폴더·계층 변경) | INIT "계층은 폴더로만" | 경로를 바꾸면 상위·하위 링크가 끊긴다. 이동을 "새 경로에 복사 + 옛 문서에 `superseded_by`"로 할지, git rename으로 할지 정한다 |
| (선택) 엔티티 명칭 통일 | UI 계획 T17(건너뜀) | `Task`·`RELEASE`·`BUG` 같은 영문 표기와 한글 표기가 섞여 있다. 바꾸면 테스트가 찾는 문구도 같이 바뀐다 |
| (선택) UI 개선의 남은 결정 | UI Ruling | 모바일에서 헤더와 `메뉴` 줄이 합쳐 96px이다(사이드바 데이터가 저장소 layout에 있어 헤더로 합치지 못했다). 다크 모드 입력칸 테두리와 입력칸 배경의 대비는 2.64:1이다(페이지 배경과의 대비는 3:1 이상). 차트에 색만으로 구분되는 쌍이 있다(범례·표 보기로 보완) |

**구현 포인트**(현재 코드를 기준으로 정리한 것):

- **쓰기 경로**: 대체는 기존 문서 수정과 새 문서 생성이 한 커밋에 들어가야 한다. 직접 커밋 대상(Task 등)은 `commitOrPropose`(`direct.ts`)를, 검토 대상(REQ·FR/NFR)은 `pm:` PR을 쓸지 문서 유형별로 정한다. 기존 분류는 WORK.md에 있다.
- **링크 무결성**: 하위 문서(Story → Epic, Task → Story, FR → REQ)가 대체된 문서를 가리키면 어떻게 할지 정한다. 자동으로 다시 연결하는지, 경고만 하는지 정한다. 대시보드 경고 패널(`warnings-panel.tsx`)에 "대체된 문서를 가리킴" 경고를 추가할 수 있다.
- **권한**: `can()`에 새 행위(예: `doc.supersede`)를 추가한다. 역할 매트릭스는 INIT §2.1에서 고른다. App 모드의 대리 경로는 APP §6.1에 따라 **REQ 등록·수정에만** 쓴다(이 계획에서 넓히려면 사용자에게 묻는다).
- **순환·중복**: `superseded_by` 순환(A→B→A)과 대체 체인(A→B→C)을 읽기에서 막고 표시한다.
- **E2E 시나리오**: 대체 생성(새 문서와 옛 문서가 한 커밋), 상세 안내 링크, 목록에서 대체 문서 처리, 하위 링크 경고, 보호 브랜치일 때 PR 경유, 충돌 처리.

## 5. 열린 질문 (사용자와 정할 것, 중요한 순서)

1. **Plan 5 범위**: 문서 대체·이동만 하는가, §4의 선택 항목(엔티티 명칭 통일, UI 남은 결정)도 넣는가? 멀티테넌트 공개 App, GitHub 외 호스팅 서비스(NFR-5·6)는 계속 미룰지 확인한다.
2. **대상 문서 유형**: REQ, FR/NFR, Epic, Story, Task, OPS, TEST, BUG, RELEASE 중 어떤 유형을 대체할 수 있는가? 승인된 FR/NFR을 대체하면 다시 승인이 필요한가?
3. **이동의 의미**: 폴더(계층) 이동을 `superseded_by` 기반 복사로 할지, git rename(경로 변경 + 링크 갱신)으로 할지 정한다.
4. **누가 할 수 있는가**: 행위별 역할과 GitHub 권한. 검토 대상 문서는 `pm:` PR로만 할지 정한다.
5. **읽기 표시**: 대체된 문서를 목록, 추적표, 차트에서 숨기는가, 흐리게 보여주는가, 필터로 고르게 하는가? "내 할 일"에서는 어떻게 하는가?
6. **하위 링크 처리**: 대체 시 하위 문서의 상위 링크를 새 문서로 자동 변경하는가(같은 커밋), 경고만 하는가?
7. **되돌리기**: 대체를 취소하는 UI가 필요한가(`superseded_by` 제거)?

## 6. Subagent-driven 운영 메모 (Plan 2~4에서 배운 것)

- **작업 공간**: `.superpowers/sdd/<plan>/`(git-ignored).
  - 원장 `progress.md`에 preflight 표, `Ruling:` 줄, 태스크별 완료 줄을 남긴다.
  - 계획이 끝나면 작업 공간을 지운다(4a·4b·UI 작업 공간은 지웠다).
  - 리뷰어 템플릿은 `.superpowers/sdd/reviewer-instructions.md`다.
- **스크립트**: `~/.copilot/installed-plugins/superpowers-marketplace/superpowers/skills/subagent-driven-development/scripts/`에 있다.
  - `sdd-workspace <plan>`
  - `task-brief <plan> N`
  - `review-package <plan> BASE HEAD`
- **모델**
  - implementer: `general-purpose` + sonnet급, background로 실행한다. 수정 라운드는 같은 에이전트에 `write_agent`로 보낸다.
  - task reviewer: sonnet급, sync로 실행한다. 수정 뒤 scoped re-review: sonnet급.
  - 최종 전체 리뷰: opus급(`requesting-code-review/code-reviewer.md` 템플릿). 4b에서는 Minor 4건, UI에서는 Important 3건과 Minor 13건을 찾았다.
  - 사용자가 "사소한 이슈까지 모두 해결"을 요구하므로 Minor도 모두 고친다.
- **dispatch에 넣을 것**
  - 브리프 경로, 이전 태스크의 인터페이스, 보고서 경로
  - "subagent를 띄우지 않는다"
  - "기존 파일을 다시 포맷하지 않는다"
  - "E2E 후 자기 번호 외 스크린샷은 되돌린다"
- **병렬 실행**: implementer를 둘 이상 동시에 띄우지 않는다. 읽기 전용 리뷰어와 implementer 하나는 동시에 돌려도 된다.
- **알려진 함정**
  - 이전 실행의 서버가 :4010, :3100, :3101을 잡고 있으면 E2E가 실패한다. PID로 종료한다(`pkill` 금지).
  - E2E의 App 토큰 수명이 짧으면 매 요청마다 갱신이 일어난다. prefetch가 겹치면 이미 쓴 refresh token을 다시 쓰게 된다. 4b에서 prefetch stub을 로그인 전에 설치하고 `networkidle` 대신 구체적인 신호를 기다리도록 고쳤다. 새 App 시나리오도 같은 방식을 쓴다.
  - Next는 이전 경로 DOM을 숨긴 채 남긴다. E2E는 role 기반 locator를 쓴다.
  - `conflict-next-commit`은 다음 contents 읽기에서 소비된다. 화면을 띄운 뒤 저장 직전에 켠다.
  - 보드 E2E(dnd-kit 키보드)는 `aria-live` 알림을 기다린 뒤 다음 키를 보낸다.
  - DataGrid는 행을 가상화한다(explorer의 행 높이는 `ROW_HEIGHT = 64`). 휴대폰 폭에서는 첫 열 고정이 꺼진다.
  - 조회 시각이 스크린샷에 찍혀서, E2E를 돌릴 때마다 일부 스크린샷이 바뀐다. 되돌린다.

## 7. 이후 계획 (참고)

| Plan | 범위 |
|---|---|
| 미정 | 멀티테넌트 공개 App 전환(NFR-5), GitHub 외 호스팅 서비스 구현체(NFR-6) |
| 미정 | REQ 등록·수정 외의 대리 작성(보드 상태 변경, 댓글, FR/NFR 의견), stakeholder의 REQ 등록(APP §2.1 제외 항목) |
| 미정 | 설치에 저장소를 자동으로 추가하는 기능, webhook(APP §2.1: 현재는 쓰지 않는다) |
