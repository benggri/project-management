# Plan 6 인계 문서 — Plan 5 이후 남은 항목

> 새 세션에서 다음 계획을 바로 시작할 수 있도록 현재 상태, 후보 범위, 규칙, 열린 질문을 정리한다.
> 작성: 2026-12-19. 기준 커밋: `58e0c8d`(main, origin에 push됨).
> Plan 5(문서 대체·폐기·되살리기)를 마친 직후다.

## 0. 새 세션에서 이렇게 시작한다

새 세션의 첫 메시지 예시:

```
/superpowers:brainstorming @benggri/project-management/docs/requirements/2026-12-19/02/hand-off-plan6.md
이 인계 문서대로 Plan 6을 시작해주세요.
```

진행 순서는 Plan 2~5와 같다.

1. **brainstorming**
   - 이 문서와 §1의 문서를 읽는다.
   - §5의 열린 질문을 사용자와 정리한다. **첫 질문은 Plan 6의 범위(§5-1)**다.
   - 새 요구사항 문서를 만든다. 예: `docs/requirements/2026-12-19/02/<NAME>.md`. 날짜가 바뀌었으면 그 날짜 폴더에 만든다.
   - 요구사항 문서는 builder-check subagent의 검토와 사용자 승인을 받은 뒤 커밋한다.
2. **writing-plans**
   - 계획은 `docs/superpowers/plans/<날짜>-<name>.md`에 쓴다.
   - 형식은 `docs/superpowers/plans/2026-12-19-lifecycle-5.md`를 따른다(Global Constraints, Review Focus, Interfaces 블록, `### Task N:` 제목).
   - SDD 스크립트 `task-brief`는 `### Task N` 제목만 인식한다.
3. **실행**: 사용자는 2a~5에서 모두 **Subagent-driven**을 골랐다. Plan 5에서는 "계획에 이슈가 없다면 Subagent로 진행하세요"라고 미리 지시했다. 같은 방식으로 진행하되 다시 확인한다. §6의 운영 메모를 참고한다.
4. **마무리**
   - Playwright E2E와 스크린샷을 갱신한다.
   - 최종 리뷰에서 나온 **사소한 이슈까지 모두 수정**한다. **이번 단계에서 할 일을 다른 단계로 미루지 않는다**(사용자가 여러 번 강조).
   - 사용자에게 **한국어로** 짧게 보고한다. "제가 정한 사항(Ruling)" 목록을 비용과 함께 보여주고, push 전에 묻는다.

## 1. 먼저 읽을 문서

| 문서 | 이유 |
|---|---|
| `docs/requirements/2026-12-17/01/INIT.md` | OKF 연결 규칙(§4.1), 역할 매트릭스(§2.1), 문서 유형 |
| `docs/requirements/2026-12-17/04/WRITE.md` | §4 쓰기 기반(오류, 충돌, 보호 브랜치, 중간 실패) |
| `docs/requirements/2026-12-18/02/WORK.md` | 직접 커밋 대상과 `pm:` PR 대상의 구분, 상태 전이 |
| `docs/requirements/2026-12-18/03/APP.md` | §2.1 제외 항목, §6 대리 작성 |
| `docs/requirements/2026-12-19/01/LIFECYCLE.md` | **Plan 5 요구사항.** §2.1 제외 항목이 Plan 6 후보의 대부분이다 |
| `docs/requirements/2026-12-17/02/UI.md` | UI 규칙. 토큰 값은 `globals.css`가 최신이다 |
| `docs/superpowers/plans/2026-12-18-ui-design.md` | UI 토큰·컴포넌트 규칙(Part 2). 새 화면은 이 규칙을 따른다 |
| `docs/superpowers/plans/2026-12-19-lifecycle-5.md` | 가장 최근 계획 형식 |
| `.claude/skills/apple-design/SKILL.md` | 사용자가 UI 작업에 쓰라고 지정한 디자인 스킬(`.claude/`는 untracked이며 커밋하지 않는다) |

## 2. 현재 상태 (Plan 1 ~ **Plan 5 완료**)

- **앱 위치**: `application/project-management`. `npm run dev`로 :3001에서 띄운다. worktree 없이 main에서 직접 작업한다(사용자 지시).
- **테스트**: 모두 통과한다.
  - vitest 933개, lint, `tsc --noEmit`, build
  - Playwright E2E 125개
    - `oauth` 프로젝트(:3100): `dashboard` 27, `write` 17, `write-2b` 16, `work-3a` 23, `work-3b` 15, **`lifecycle-5` 10**
    - `app` 프로젝트(:3101): `app-4a` 11, `app-4b` 6
  - 스크린샷은 `docs/e2e-test/01~90`과 `15-dashboard-tablet-768`이다. **다음 번호는 91이다.**
- **인증 모드와 대리 작성**: Plan 4와 같다(`hand-off-plan5.md` §2 참고). 대리 경로는 여전히 REQ 등록·수정에만 쓴다.
- **Plan 5에서 추가한 것**(문서 수명)
  - **OKF 규칙**: 폐기는 `status: deprecated`, 대체는 `superseded_by: /<docs 기준 경로>`를 더한다. 앱의 `x-pm-status`는 건드리지 않는다. 파일은 지우거나 옮기지 않는다.
  - **대상 유형**: REQ, FR, NFR, Task, OPS, TEST, BUG(`LIFECYCLE_TYPES`). Epic·Story·RELEASE는 제외했다.
  - **방법**: 같은 폴더의 새 문서로 대체, 같은 유형의 기존 문서로 대체, 폐기, 되살리기.
  - **반영 경로**: REQ는 `pm:request` PR, FR/NFR은 `pm:requirement` PR로 간다. 이 PR이 병합되면 옛 문서가 폐기된다. 나머지 유형은 직접 커밋하고, 보호 브랜치면 `pm:direct` PR로 간다(`commitOrPropose`).
  - **권한**: `can("doc.supersede")`와 `lifecycleDecision(ctx, type)`를 쓴다. 유형별 역할이 있고, read 권한은 거부하며, 대리 경로는 쓰지 않는다. read 사용자에게는 비활성 버튼과 `저장소 쓰기 권한이 없습니다`가 보인다.
  - **읽기**
    - 상세 배너: `대체됨 → X` 또는 `폐기됨`.
    - 새 문서의 `대체한 문서` 그룹.
    - 대시보드 집계, 내 할 일, 보드에서는 대체·폐기된 문서를 뺀다.
    - 추적표와 작업 표에는 `대체·폐기 포함` 체크박스가 있다. 켜면 흐리게 보이고 배지가 붙는다.
    - 경고 패널에 `대체된 문서를 가리킴`이 나온다.
    - 체인은 `MAX_CHAIN`까지만 따라간다. 순환도 막는다.
  - **검토 화면**: 설명 문장(`lifecycleSentence`), 옛 문서와 새 문서 링크, `변경 요청 닫기` 버튼(의견 필수)을 보여준다. 검토 배지 `대체 검토 중` 등이 있다.
  - **서버 방어**: 폐기된 문서는 상태 변경, 배정, 작업 문서 수정, 테스트 기록, REQ 수정에서 거부한다(`이미 대체·폐기된 문서입니다`). 대체·폐기 PR은 검토 화면에서 일반 수정으로 바꿀 수 없다. decide에서 대상을 다시 검증한다(`TARGET_CHANGED`).
  - **화면 경로**: 대체·폐기 화면은 `/repos/{o}/{r}/docs/{docPath}/lifecycle`이다. Next는 catch-all 뒤에 경로를 붙일 수 없어서, `docs/[...path]` 페이지가 마지막 경로가 `lifecycle`일 때 `lifecycle-content.tsx`를 그린다.
  - **관련 코드**
    - `src/lib/pm/lifecycle.ts`(읽기 모델, 순수 함수)
    - `src/lib/write/lifecycle.ts`(`loadLifecycleForm`, `changeLifecycle`)
    - `src/lib/write/decide.ts`(`close` 판정)
    - `src/lib/write/context.ts`(`openChangeRequestDocs`)
    - `src/components/detail/lifecycle-banner.tsx`, `src/components/write/lifecycle-form.tsx`
  - **E2E mock**: 저장소 `acme/life`(`LIFE_REPO`)를 추가했다. 협업자는 alice(admin, owner), bob(write, manager), dave(developer), frank(qa), erin(read, client)다. mock 제어 `GET /__mock/repo-log`도 추가했다.

## 3. 반드시 지킬 규칙 (Plan 2~5와 같다)

- **대화**: 사용자에게는 **항상 한국어로**, 짧게 답한다.
- **Git**
  - 작성자는 `benggri <benggri@gmail.com>`이다(`git -c user.name=benggri -c user.email=benggri@gmail.com commit`).
  - 우리 커밋에는 **`Co-authored-by` 트레일러를 넣지 않는다.**
  - 경로를 명시해서 stage한다. `.claude/`와 `.superpowers/`는 stage하지 않는다.
  - push는 사용자에게 묻고 한다.
- **비밀 정보**: `application/project-management/.env.local`은 **읽지도, 커밋하지도 않는다.**
- **아키텍처**
  - 호스팅 서비스 API는 서버에서만 호출한다.
  - 화면·도메인 코드는 `@/lib/vcs`만 import한다. shadcn 프리미티브는 `@/components/shared/ui`로만 import한다(둘 다 ESLint가 강제한다).
  - `lib/pm`은 `lib/write`를 import하지 않는다.
  - 저장소·조직 이름을 하드코딩하지 않는다.
  - 새 의존성은 추가하지 않는다. `@testing-library`도 없으므로 컴포넌트 테스트는 jsdom과 React `act`로 쓴다.
- **데이터**
  - 앱 DB와 캐시 없이 매번 GitHub에서 읽는다.
  - 권한은 서버에서 `can()`으로 다시 판단한다.
  - 폐기된 문서에 대한 쓰기는 서버에서 거부한다(Plan 5).
- **OKF**: `type` 필수, 앱 필드는 `x-pm-` 접두어, 계층은 폴더로만 나타낸다. 모르는 키와 본문을 보존하고, 삭제 대신 `status: deprecated` + `superseded_by`를 쓴다.
- **Next 16**
  - `cacheComponents: true`라서 동적 데이터는 `<Suspense>` 안에 둔다.
  - 실패해도 입력이 남아야 하는 폼은 제어 상태로 만든다.
  - Server Action 시그니처는 `(_prev, form)`이다. 쓰기 후 `revalidatePath("/repos/[owner]/[repo]", "layout")`를 부른다.
  - catch-all 경로 뒤에는 경로를 붙일 수 없다(§2 화면 경로 참고).
- **UI**
  - 한국어 문구, 상태 토큰 색을 쓴다. 진행 중에는 `aria-busy`와 비활성화를 걸고, 낙관적 UI는 쓰지 않는다. 키보드와 스크린리더를 지원한다.
  - 포커스 링, 카드, mono ID, `nativeSelectClass`, `DisabledReason`(비활성 버튼 + 이유) 규칙을 따른다.
  - UI 작업에는 **apple-design 스킬**을 쓴다.
- **중간 실패**: 이미 만든 것은 지우지 않고, 무엇까지 됐는지 링크와 함께 보여준다(WRITE §4.5).
- **E2E**
  - `npm run test:e2e`가 mock(:4010), oauth 앱(:3100), App 앱(:3101)을 빌드한 뒤 실행한다(workers=1, 약 10분).
  - 스크린샷은 내용이 실제로 바뀐 것만 커밋하고, 렌더링 잡음은 `git checkout -- docs/e2e-test`로 되돌린다.
- **서식**: prettier 설정이 없다. 기존 스타일(폭 120)을 따르고, **prettier를 돌리거나 기존 파일을 다시 포맷하지 않는다.** Plan 5에서 implementer가 prettier를 돌려 80폭으로 바뀐 일이 있었다.

## 4. Plan 6 후보 범위

| 기능 | 근거 | 요약 |
|---|---|---|
| **폴더(계층) 이동** | LIFECYCLE §2.1 제외 | 하위 트리 이동, git rename 여부, 하위·참조 링크 갱신. 위험이 커서 Plan 5에서 뺐다 |
| Epic·Story·RELEASE 대체·폐기 | LIFECYCLE §2.1 제외 | Epic·Story는 하위 문서가 폴더 안에 있어서 폴더 이동과 함께 정해야 한다 |
| 다른 유형으로 대체 | LIFECYCLE §2.1 제외 | 예: BUG를 Task로. 번호 체계와 반영 경로가 달라진다 |
| 링크 자동 재연결 | LIFECYCLE §6 | 지금은 경고만 한다. 대체 시 참조 문서의 링크를 새 문서로 바꿔주는 기능 |
| 엔티티 명칭 통일 | UI 계획 T17 | `Task`·`RELEASE`·`BUG` 같은 영문 표기와 한글 표기가 섞여 있다. 테스트 문구도 같이 바뀐다 |
| UI 남은 결정 | UI Ruling | 모바일 헤더와 `메뉴` 줄이 합쳐 96px이다. 다크 모드 입력칸 대비는 2.64:1이다. 차트에 색으로만 구분되는 쌍이 있다 |
| 대리 작성 확대 | APP §2.1 | REQ 등록·수정 외의 대리 작성(보드 상태 변경, 댓글, FR/NFR 의견), stakeholder의 REQ 등록 |
| 설치·webhook | APP §2.1 | 설치에 저장소 자동 추가, webhook |
| 멀티테넌트 공개 App, 다른 호스팅 서비스 | NFR-5·6 | 계속 미뤄 왔다 |

**Plan 5에서 남긴 작은 사항**(Ruling으로 받아들인 것, 고칠지 정한다):

- 문서 2개짜리 `pm:direct` PR이 대체·폐기로 인식되면, 그 PR의 다른 문서에 대한 `대체 반영 대기` 배너가 빠질 수 있다. `pendingLifecycle`이 일찍 반환한다(`src/lib/pm/lifecycle.ts`). 실제로 생기는 경우는 찾지 못했다.
- `changeDocStatus`가 Task/BUG/OPS 문서를 두 번 읽는다(폐기 확인, 보드 저장). API 호출이 하나 는다.
- Plan 5의 새 테스트 코드 일부가 한 줄 120자를 넘는다(`decide.test.ts`, `edit.test.ts`, `tests.test.ts`).
- 상태 외에 바뀐 게 없는 문서 1개짜리 PR은 일반 수정으로 본다. 그래서 되살리기 경쟁 상황에서 `TARGET_CHANGED` 문구가 나오지 않는다.
- `대체·폐기 포함` 체크박스는 '적용 중인 필터' 수에 들어가지 않는다.
- 대체·폐기 검토 화면의 결정 버튼은 기존 `변경 수락`/`반려` 문구를 쓴다.

## 5. 열린 질문 (사용자와 정할 것, 중요한 순서)

1. **Plan 6 범위**: §4에서 무엇을 하는가? 추천 순서:
   - (A) 폴더 이동 + Epic·Story 대체·폐기. Plan 5의 자연스러운 다음 단계지만 위험이 가장 크다.
   - (B) 엔티티 명칭 통일 + UI 남은 결정 + Plan 5 작은 사항. 작고 안전하다.
   - (C) 대리 작성 확대.
2. (A를 고르면) 이동 방식: "새 경로에 복사 + 옛 문서 `superseded_by`"인가, git rename + 링크 일괄 갱신인가? 하위 트리 전체를 한 커밋에 담는가? 검토 대상 문서가 섞이면 PR 하나로 하는가?
3. (A를 고르면) 하위 문서의 링크를 자동으로 다시 연결하는가, 경고만 하는가?
4. (B를 고르면) 명칭 표기 기준: 한글로 통일하는가, `type` 값 그대로 쓰는가? 화면 문구만 바꾸는가, 문서 템플릿도 바꾸는가?
5. (C를 고르면) 어떤 행위를 대리 경로로 열 것인가? 위조 방지 규칙(PR 본문 마지막 문단 작성자 줄)을 어떻게 넓히는가?
6. §4의 Plan 5 작은 사항을 이번 계획에 넣을 것인가?

## 6. Subagent-driven 운영 메모 (Plan 2~5에서 배운 것)

- **작업 공간**: `.superpowers/sdd/<plan>/`(git-ignored).
  - 원장 `progress.md`에 preflight 표, `Ruling:` 줄, 태스크별 완료 줄, 최종 수정 단계로 넘길 항목(parked)을 남긴다.
  - 각 subagent에게 넘길 공통 제약은 `global-constraints.md` 파일로 만들어 경로로 넘긴다.
  - 계획이 끝나면 작업 공간을 지운다(Plan 5 작업 공간은 지웠다).
  - 리뷰어 템플릿은 `.superpowers/sdd/reviewer-instructions.md`다.
- **스크립트**: `~/.copilot/installed-plugins/superpowers-marketplace/superpowers/skills/subagent-driven-development/scripts/`에 있다. 저장소 루트에서 계획 파일의 절대 경로로 실행한다.
  - `sdd-workspace <plan>`
  - `task-brief <plan> N`
  - `review-package <plan> BASE HEAD`
- **모델**(Plan 5 기준)
  - implementer: `general-purpose` + claude-sonnet-5.5, background로 실행한다. 수정 라운드는 같은 에이전트에 `write_agent`로 보낸다.
  - task reviewer: sonnet-5.5, sync로 실행한다. scoped re-review는 sonnet-5.5나 haiku-5.5로 한다.
  - 최종 전체 리뷰: claude-opus-5.5(`requesting-code-review/code-reviewer.md` 템플릿). Plan 5에서는 Important 4건, Minor 14건이 나왔다. 대부분 태스크 경계를 넘는 서버 방어 누락이었다.
  - 최종 리뷰 결과는 파일(`final-review-findings.md`)로 써서 수정 에이전트 **하나**에 넘긴다.
- **dispatch에 넣을 것**
  - 브리프 경로, 이전 태스크의 인터페이스, 보고서 경로
  - "subagent를 띄우지 않는다"
  - "prettier를 돌리거나 기존 파일을 다시 포맷하지 않는다"
  - "E2E 후 자기 번호 외 스크린샷은 되돌린다"
- **계획을 쓸 때 주의**
  - 계획 브리프와 요구사항이 다르면 요구사항이 이긴다. Plan 5에서 브리프의 "read 사용자 버튼 없음"을 요구사항 §8.2에 맞춰 "비활성 + 이유"로 바꿨다.
  - "화면에서 막음"만 계획에 쓰면 서버 방어가 빠진다. 기존 쓰기 함수 전부에 서버 검사를 넣는 태스크를 명시한다.
  - 기존 함수 이름과 겹치는지 preflight에서 확인한다. Plan 5에서는 `targetProblem`이 겹쳐 `supersedeTargetProblem`으로 바꿨다.
- **병렬 실행**: implementer를 둘 이상 동시에 띄우지 않는다. 읽기 전용 리뷰어와 implementer 하나는 동시에 돌려도 된다.
- **알려진 함정**
  - 이전 실행의 서버가 :4010, :3100, :3101을 잡고 있으면 E2E가 실패한다. PID로 종료한다(`pkill` 금지).
  - E2E의 App 토큰 수명이 짧으면 prefetch가 겹쳐 refresh token을 다시 쓰게 된다. prefetch stub을 로그인 전에 설치하고, `networkidle` 대신 구체적인 신호를 기다린다.
  - Next는 이전 경로 DOM을 숨긴 채 남긴다. E2E는 role 기반 locator를 쓴다.
  - `conflict-next-commit`은 다음 contents 읽기에서 소비된다. 화면을 띄운 뒤 저장 직전에 켠다. 새 문서 대체는 충돌하면 다음 번호로 재시도하므로, 충돌 시나리오는 기존 문서 대체로 확인한다.
  - DataGrid는 jsdom에서 행을 그리지 않는다. 컴포넌트 테스트는 건수 문구나 셀 컴포넌트를 따로 확인한다. E2E에서는 실제 행을 확인한다.
  - mock의 커밋 기록은 App 모드에서만 남는다. oauth 시나리오에서는 `GET /__mock/repo-log`로 기본 브랜치 커밋을 확인한다.
  - 조회 시각이 스크린샷에 찍혀서, E2E를 돌릴 때마다 일부 스크린샷이 바뀐다. 되돌린다.

## 7. 이후 계획 (참고)

| Plan | 범위 |
|---|---|
| 미정 | §4 중 Plan 6에서 고르지 않은 항목 |
| 미정 | 멀티테넌트 공개 App 전환(NFR-5), GitHub 외 호스팅 서비스 구현체(NFR-6) |
