# Plan 3 인계 문서 — 개발·테스트·배포 쓰기, 역할별 첫 화면, 문서 상세, 칸반 드래그

> 새 세션에서 Plan 3을 바로 시작할 수 있도록 현재 상태, 범위, 규칙, 열린 질문을 정리한다.
> 작성: 2026-12-18. 기준 커밋: `fc0cb8c` (main, origin에 push됨). Plan 2b 완료 직후.

## 0. 새 세션에서 이렇게 시작한다

새 세션의 첫 메시지 예시:

```
/superpowers:brainstorming @benggri/project-management/docs/requirements/2026-12-18/02/hand-off-plan3.md
이 인계 문서대로 Plan 3을 시작해주세요.
```

진행 순서는 2a·2b와 같다.

1. **brainstorming**
   - 이 문서와 §1의 문서를 읽는다.
   - §5의 열린 질문을 사용자와 정리한다. **첫 질문은 Plan 3 분할(§5-1)**이다.
   - Plan 3은 `WRITE.md`(Plan 2 요구사항) 범위 밖이다. 그래서 **새 요구사항 문서**를 만든다. 예: `docs/requirements/2026-12-18/02/WORK.md`. 근거는 INIT §2.1, §3, §4.3, §5.4, §5.6, §5.7과 CHARTS-GRID D1(WRITE §10-1)이다.
   - builder-check subagent의 검토와 사용자 승인을 받은 뒤 커밋한다.
2. **writing-plans**
   - `docs/superpowers/plans/2026-12-18-work-3a.md`처럼 분할 단위마다 작성한다.
   - 형식은 `docs/superpowers/plans/2026-12-18-write-2b.md`를 따른다(Global Constraints, Review Focus, Interfaces 블록).
3. **실행**: 사용자가 2a·2b에서 **Subagent-driven** 방식을 선택했다. 같은 방식으로 진행하되, 다시 확인한다. §6의 운영 메모를 참고한다.
4. **마무리**
   - Playwright E2E와 스크린샷을 갱신한다.
   - 최종 리뷰에서 나온 **작은 이슈까지 모두 수정**한다. 이번 계획의 일을 다음 단계로 넘기지 않는다(2b에서 사용자가 요청한 방식).
   - 사용자에게 한국어로 짧게 보고한다. "제가 정한 사항(Ruling)" 목록을 비용과 함께 보여준다. push 전에 묻는다.

## 1. 먼저 읽을 문서

| 문서 | 이유 |
|---|---|
| `docs/requirements/2026-12-17/01/INIT.md` | **Plan 3 요구사항의 원천.** §2.1 권한 매트릭스, §3 업무 흐름, §4 문서 구조(Epic/Story/Task/BUG/OPS 폴더), §4.2 front-matter 예시, §4.3 유형별 상태, §5.4 쓰기(직접 커밋 대상), §5.6 개발·테스트·배포, §5.7 역할별 첫 화면·문서 상세 |
| `docs/requirements/2026-12-17/04/WRITE.md` | §2.1 Plan 3으로 넘긴 항목, §4 쓰기 기반(충돌 §4.3, 브랜치 보호 §4.4), §10-1 칸반 드래그 결정, §11 2a·2b 구현 결과 |
| `docs/requirements/2026-12-17/03/CHARTS-GRID.md` | 작업 표(`#work`) DataGrid, D1 결정 기록 |
| `docs/requirements/2026-12-17/02/UI.md` | UI 규칙(토큰, 접근성, 한국어 문구) |
| `docs/superpowers/plans/2026-12-18-write-2b.md` | 가장 최근 계획 형식과 2b 인터페이스 |
| `docs/requirements/2026-12-18/01/hand-off-plan2b.md` | 2b 인계. §2에 2a까지 만든 것의 상세 목록이 있다 |

## 2. 현재 상태 (Plan 1 + UI + 차트·그리드 + Plan 2a + **Plan 2b 완료**)

- **앱 위치**: `application/project-management`. `npm run dev`로 :3001에서 띄운다.
  - worktree를 쓰지 않고 main에서 직접 작업한다(사용자 지시).
  - Next API는 `node_modules/next/dist/docs/`에서 확인한다.
- **테스트**: 모두 통과한다.
  - vitest 408개, lint, `tsc --noEmit`, build
  - Playwright E2E 59개(`e2e/dashboard.spec.ts` 26, `e2e/write.spec.ts` 17, `e2e/write-2b.spec.ts` 16)
  - 스크린샷은 `docs/e2e-test/01~45`. Plan 3은 **46번부터** 쓴다.
- **2a에서 만든 것**: `hand-off-plan2b.md` §2를 본다(VcsClient 쓰기 메서드, 오류 타입, `src/lib/write/` 흐름, `okf-write.ts`, `can()`, 공통 UI, Server Action 패턴).
- **2b에서 만든 것**
  - **VcsClient**: `listCreatableOwners()`(본인 + 조직, `{login, kind, admin}`), `createRepository({owner, name, description, private})`(`auto_init`). 422는 `VcsConflictError`, 403은 `VcsForbiddenError`로 바뀐다.
  - **권한**: `WriteAction`에 `skeleton.init`(write만 필요, `membersKnown` 검사보다 앞)과 `members.edit`(owner·manager)을 추가했다. Plan 3의 행위(작업 생성·할당·상태 변경·TEST·BUG·RELEASE)는 **아직 없다**.
  - **쓰기 흐름**(`src/lib/write/`)
    - `repos.ts`: 저장소 생성 + 골격 커밋, 생성 직후 head 조회 1000ms × 5회 재시도, 실패 시 partial
    - `skeleton.ts`: `pm:init` PR, 없는 파일만 추가, 열린 PR 재사용
    - `members.ts`: `pm:members` PR, 열린 PR 중 가장 오래된 것의 브랜치에 이어서 커밋, 서버에서 login·레이어 재검증
  - **순수 도메인**(`src/lib/pm/`)
    - `skeleton.ts`: `SKELETON_PATHS`(7개), `MEMBERS_PATH`, `skeletonDecision`, `NO_FIRST_COMMIT_REASON`
    - `members-write.ts`: members.md YAML 노드를 텍스트 스플라이싱으로 제자리 수정한다(주석·모르는 키 보존). 위험한 형식은 `FrontMatterError`로 거부한다. **Plan 3에서 front-matter 필드(상태·담당자)를 바꿀 때 참고할 패턴이다.** 다만 일반 필드는 2a `okf-write.ts` `setFields`로 충분하다.
  - **화면**
    - `/repos/new`(`new-repo-form.tsx`)
    - `/repos/[owner]/[repo]/members/edit`(`members-editor.tsx`, DataGrid 셀 편집, 체크박스)
    - 대시보드: `skeleton-offer.tsx`, `direct-banner.tsx`(열린 `pm:direct` PR 경고, `role=status`), `members-panel.tsx`의 [역할 편집]
  - **운영 PR**: `pm:init`/`pm:members`/`pm:direct` PR은 검토 목록과 사이드바 개수에서 제외한다.
  - **WriteResultView**: 링크 라벨에 ↗를 넣지 않는다. 뷰가 외부 링크에만 붙인다. `/`로 시작하는 링크는 `next/link`로 렌더링한다.
- **Plan 3이 그대로 쓸 수 있는 것**
  - `src/lib/write/direct.ts` `commitOrPropose(FileChange[])`: 직접 커밋을 시도하고, 보호로 막히면 `pm:direct` PR을 만든다. **아직 화면에서 쓰는 곳이 없다.** Plan 3의 직접 커밋 대상이 처음 쓰게 된다. 대시보드 `DirectBanner`는 이미 이 PR을 표시한다.
  - `commitFiles`의 `expectedHeadSha`로 동시 수정 충돌을 감지한다(`VcsConflictError` → "다시 불러오기" 안내).
  - `src/lib/pm/ids.ts` `nextDocId`: 유형별 번호 채번
  - `src/lib/pm/work.ts`: `WorkType`(`epic|story|task|ops-task|bug`), `WORK_STATUS_ORDER`, `buildWorkItems`, 필터·정렬. 작업 표(`work-explorer.tsx`)가 쓰고 있다. 칸반은 이 모델 위에 만든다.
  - `src/lib/pm/graph.ts`: 폴더 계층 + 링크 그래프. Epic/Story 상태는 하위 Task에서 계산한다(저장하지 않음).
  - `src/lib/pm/members.ts` `parseMembers`/`rolesOf`: 담당자 후보와 레이어 필터(INIT §2 "레이어는 할당 시 필터")
- **E2E mock**(`e2e/mock-github/`)
  - `state.ts`: 저장소별 상태로 일반화되어 있다. 생성한 저장소도 상태를 가진다.
  - 저장소: `acme/app`, `acme/empty`(커밋 없음, 409), `acme/blank`(README만), `acme/large`, `acme/write`
  - 사용자(`MockViewer`): alice(owner, acme admin, beta 멤버), bob(manager), carol(client), dave(developer/read), erin(read collaborator, members.md에 없음). **qa 역할 사용자는 아직 없다.** Plan 3의 QA 시나리오에 필요하면 추가한다.
  - `mockControl`: `expire`, `reset`, `commits-fail`, `viewer`, `conflict-next-commit`(`{branch?}`), `protect-merge`(`{repo}`), `seed-change-request`
  - `e2e/helpers.ts`: `loginAs`, `shot`, `seedChangeRequest`
  - **보호된 기본 브랜치에 대한 직접 커밋 거부**를 흉내 내는 컨트롤은 아직 없다. `commitOrPropose`의 PR 경유 E2E에 필요하다(`protect-merge`는 병합만 막는다).

## 3. 반드시 지킬 규칙 (2a·2b와 같다)

- **Git**
  - 작성자는 `benggri <benggri@gmail.com>`(설정되어 있음).
  - **`Co-authored-by` 트레일러를 넣지 않는다.**
  - 경로를 명시해서 stage한다.
  - push는 사용자에게 묻고 한다.
- **비밀 정보**: `application/project-management/.env.local`은 **읽지도, 커밋하지도 않는다.**
- **아키텍처**
  - 호스팅 서비스 API는 서버에서만 호출한다.
  - 화면·도메인 코드는 `@/lib/vcs`만 import한다(ESLint가 강제).
  - `lib/pm`은 `lib/write`를 import하지 않는다(순수 도메인).
  - 중립 이름을 쓴다(`ChangeRequest`, `Conversation`). 새 메서드는 `VcsClient`에 추가하고, GitHub 구현은 `src/lib/vcs/github/`에 둔다.
- **데이터**
  - 앱 DB·캐시 없이 매번 GitHub에서 읽는다.
  - 토큰은 서버 쿠키 세션에만 둔다.
  - 권한 판단은 서버(Server Action)에서 같은 `can()`으로 다시 한다. 클라이언트가 보낸 값(상태·담당자·레이어)은 서버에서 다시 검증한다.
- **OKF**
  - `type`은 필수다. 앱 필드는 `x-pm-` 접두어를 붙인다.
  - 계층은 폴더로만 표현한다(Task의 상위 Story·Epic을 front-matter에 적지 않는다).
  - **모르는 키와 본문을 보존한다.**
- **Next 16**
  - `cacheComponents: true`라서 동적 데이터는 `<Suspense>` 안에 둔다.
  - React 19 폼 액션은 비제어 필드를 초기화한다. 실패해도 입력이 남아야 하는 폼은 제어 상태로 만든다.
  - Server Action 시그니처는 `(_prev, form)`이고 owner/repo는 hidden input으로 보낸다. 성공하거나 쓰기가 일어나면 `revalidatePath("/repos/[owner]/[repo]", "layout")`.
- **UI**
  - shadcn base-nova를 쓴다. 링크 버튼은 `render` + `nativeButton={false}`로 만든다(2b에서는 일반 `<Link className={buttonVariants(...)}>`도 허용).
  - 문구는 한국어로 쓰고, 상태 토큰 색을 쓴다.
  - 진행 중에는 `aria-busy`를 주고 비활성화한다. **낙관적 UI는 쓰지 않는다.** 단, 칸반 드래그는 "저장 전 변경 대기" 표시이지 낙관적 커밋이 아니다(§4).
  - 키보드·스크린리더로 다룰 수 있어야 한다. 드래그에는 키보드 대안이 필요하다.
- **중간 실패**: 이미 만든 것은 지우지 않고 무엇까지 됐는지 링크와 함께 보여준다(WRITE §4.5). PR도 Issue도 없는 `pm/` 브랜치는 `discardBranch`로 정리한다.
- **E2E**
  - `npm run test:e2e`를 실행하면 mock(:4010)과 앱(:3100)을 빌드한 뒤 실행한다(workers=1).
  - 스크린샷은 `shot()`으로 저장소 루트 `docs/e2e-test/`에 찍는다.
  - 커밋할 때는 내용이 실제로 바뀐 스크린샷만 넣는다. 렌더링 잡음은 `git restore docs/e2e-test`로 되돌린다.
- **서식**: prettier 설정이 없다. 기존 스타일(폭 ~120)을 따르고, **기존 파일을 다시 포맷하지 않는다**(2b에서 여러 번 되돌렸다).

## 4. Plan 3 범위 (INIT·WRITE §2.1)

| 기능 | 근거 | 요약 |
|---|---|---|
| Epic·Story·Task·OPS 생성 | INIT §2.1, §4, §5.6 FR-D1 | manager가 승인된 FR/NFR에서 만든다. 폴더 계층(`development/epic/EPIC-n-slug/story/STORY-n-slug/task/…`)에 문서를 만들고 `x-pm-requirements`로 연결한다. **직접 커밋**(보호 시 `pm:direct` PR) |
| 할당 | INIT §2.1, FR-D1 | manager가 담당자(`x-pm-assignee`)를 지정한다. 후보는 역할 파일 + collaborators이고, developer 레이어로 걸러낸다. 직접 커밋 |
| 상태 전이 권한 | INIT §2.1, §4.3, FR-D2, FR-T3 | developer·manager는 할당 항목을 `testing`까지만 바꾼다. Task `done`과 BUG `closed`는 qa만 바꾼다. OPS는 `todo → in-progress → done`. 직접 커밋 |
| 칸반식 행 드래그 | WRITE §10-1, CHARTS-GRID D1 | 카드를 상태 열 사이로 옮긴다. 드래그는 화면 상태만 바꾼다(변경 대기 표시). **[저장]을 눌러야 커밋**한다. 여러 카드를 한 커밋에 저장하고, 저장 전에는 취소할 수 있다. 권한 밖의 전이는 놓을 수 없게 한다 |
| TEST 작성·결과 기록 | INIT FR-T1, §4.3 | qa·manager. FR/NFR에 링크한다. 상태는 `draft → ready → passed / failed`. 실행 이력(통과·실패, 실행자, 일시, 메모)은 **본문 표에 행을 추가**한다. 직접 커밋 |
| BUG 등록 | INIT FR-T2 | TEST가 실패하면 만든다. TEST·관련 Story와 연결하고 Story 폴더 `bug/`에 둔다. 상태는 `open → in-progress → testing → closed` |
| RELEASE 작성 | INIT §5.6 | owner·manager. `docs/release/RELEASE-*.md`에 범위(FR·Task)와 `x-pm-tag`(필요하면 `x-pm-repo`)를 적는다. 대시보드는 이미 태그 존재 여부를 표시한다(`tagExists`). 상태는 `planned → released` |
| 역할별 첫 화면 | INIT §5.7 | developer는 "내 할당", qa는 "테스트 대기", owner는 "승인 대기", client·business-unit은 "내 REQ 진행 상황" |
| 문서 상세 화면 | INIT §5.7, WRITE §2.1 | 본문, front-matter, 연결된 문서(양방향), 연결된 Issue/PR, 형식 경고. 병합된 문서의 Issue 댓글도 여기서 다룬다(WRITE §2.1) |

**구현 포인트**(2b까지의 코드를 읽고 정리한 것):

- **권한**: `permissions.ts`의 `WriteAction`에 다음을 추가한다(이름은 제안). `work.create`, `work.assign`, `work.status`, `test.write`, `bug.create`, `release.write`. 상태 전이는 역할만으로 정할 수 없다(할당 여부, 목표 상태). 그래서 `can()`에 `assignee`/`from`/`to` 문맥을 추가하거나, 전이 표를 따로 둔다(예: `lib/pm/transitions.ts`). 서버에서 같은 함수로 다시 확인한다.
- **직접 커밋**: 모든 Plan 3 쓰기는 `commitOrPropose`를 쓴다. 결과가 `pm:direct` PR이면 WriteResult에 PR 링크를 보여주고, 대시보드 `DirectBanner`가 표시한다. 칸반 [저장]은 여러 파일을 `FileChange[]` 한 번으로 보낸다.
- **충돌**: 칸반에서 저장하는 동안 다른 사람이 같은 파일을 바꿨다면 `expectedHeadSha` 충돌이 난다. 대기 중인 변경을 유지한 채 "다시 불러오기"를 안내할지 정해야 한다(§5-4).
- **ID와 경로**: `nextDocId`로 번호를 정한다. slug 규칙(영문·한글 제목에서 slug 만들기)은 2a의 REQ 경로 규칙을 확인해 맞춘다.
- **Epic/Story 상태**는 저장하지 않는다(INIT §4.3). 칸반에는 Task·OPS·BUG만 카드로 둘지 정해야 한다(§5-5).
- **mock 확장**
  - qa 사용자(예: `frank`)를 추가한다.
  - Epic/Story/Task가 있는 저장소 상태를 준비한다. `acme/write`를 확장하거나 새 저장소를 만든다.
  - 기본 브랜치 직접 커밋을 보호로 거부하는 `mockControl`(예: `protect-branch`)을 추가한다.
  - git 태그 생성 컨트롤이 필요할 수 있다(RELEASE 태그 확인 E2E).
- **E2E 시나리오**: Epic→Story→Task 생성, 할당, developer의 `testing`까지 전이와 `done` 금지, qa의 `done` 전이, 칸반 드래그 후 저장·취소·키보드 이동, TEST 결과 기록, 실패 시 BUG 생성, RELEASE 작성과 태그 표시, 역할별 첫 화면, 문서 상세, 보호 브랜치에서 PR 경유와 배너, 저장 중 충돌.

## 5. 열린 질문 (사용자와 정할 것, 중요한 순서)

1. **Plan 3 분할**: 범위가 2a+2b보다 크다. 제안은 다음과 같다.
   - **3a**: 작업 생성·할당·상태 전이 + 칸반 드래그 + `commitOrPropose` 첫 사용(보호 브랜치 E2E)
   - **3b**: TEST·BUG·RELEASE 작성 + 문서 상세 화면 + 역할별 첫 화면
   - 다른 안: 문서 상세를 3a로 앞당긴다. 생성·편집 결과를 확인할 곳이 필요하기 때문이다.
2. **역할별 첫 화면의 형태**: 저장소 진입(`/repos/[owner]/[repo]`)의 기본 화면을 역할에 따라 바꿀지, 대시보드 위에 "내 할 일" 섹션을 둘지 정한다. 역할이 여러 개인 사람은 어느 화면을 볼지도 정한다.
3. **상태 전이 규칙의 세부**
   - 역행(예: `testing → in-progress`)을 허용하는가?
   - manager는 할당되지 않은 항목도 바꿀 수 있는가?
   - 담당자가 없는 Task를 developer가 스스로 맡을 수 있는가?
   - OPS는 누가 `done`으로 바꾸는가(INIT은 Task·BUG만 qa로 정함)?
4. **칸반 저장 중 충돌**: 대기 중 변경을 유지하고 최신으로 다시 읽은 뒤 재적용할지, 변경을 버리고 다시 불러오게 할지 정한다. 다른 사람이 이미 같은 카드를 옮긴 경우도 정한다.
5. **칸반 대상과 배치**: Task·OPS·BUG를 한 보드에 둘지 유형별로 나눌지 정한다. 상태 집합이 다르다(Task 5개, OPS 3개, BUG 4개). 기존 작업 표(`#work`)와의 관계(탭 전환? 별도 페이지?)와 Story/레이어/담당자 필터도 정한다.
6. **생성 UI**: Epic·Story·Task를 한 화면에서 한 번에 만들지(여러 문서를 한 커밋), 하나씩 만들지 정한다. FR 하나에서 시작하는지, 여러 FR/NFR을 연결할 수 있는지도 정한다.
7. **TEST 실행 이력 표 형식**: 본문 표의 열(일시, 실행자, 결과, 메모)과 위치(`## 실행 이력` 제목)를 정한다. 사람이 고친 표를 앱이 파싱하지 못할 때 어떻게 할지도 정한다(2b `FrontMatterError`처럼 거부?).
8. **RELEASE `released` 전환 조건**: 태그가 실제로 있어야 `released`로 바꿀 수 있는가? 태그 생성은 범위 밖인가(앱은 확인만)?
9. **문서 상세 화면의 편집**: 상세 화면에서 상태·담당자를 바로 바꿀 수 있게 할지, 읽기 전용으로 둘지 정한다. 병합된 문서의 Issue 댓글 작성을 포함할지도 정한다.

## 6. Subagent-driven 운영 메모 (2a·2b에서 배운 것)

- **작업 공간**: SDD 작업 공간은 `.superpowers/sdd/<plan>/`(git-ignored)이다. 원장 `progress.md`에 Ruling, 태스크별 완료 줄을 남긴다. 2b 작업 공간은 끝난 뒤 지웠다.
- **모델**
  - implementer: `general-purpose`, sonnet급, **background 모드**
    - 수정 라운드는 같은 에이전트에 `write_agent`로 보낸다.
    - 세션이 재개되면 진행 중이던 implementer가 끊길 수 있다. 그때는 새 implementer에게 "작업 트리에서 이어서 완료"를 지시한다(2b Task 6).
  - task reviewer: sonnet급, sync. `reviewer-instructions.md` 파일을 만들어 넘긴다.
  - 최종 전체 리뷰: opus급. 2b에서 Important 2건과 Minor 6건을 찾았다.
- **dispatch에 넣을 것**
  - 이전 태스크 인터페이스를 짧게 적는다.
  - "E2E 스크린샷은 자기 번호만 커밋, 나머지는 `git restore docs/e2e-test`"
  - "기존 파일을 다시 포맷하지 않는다"(2b에서 수정 라운드 3번의 원인)
  - "작은 이슈도 수정 라운드에서 고친다"(사용자 지시)
- **controller 주의**: 수정 지시를 쓰기 전에 스펙을 다시 확인한다. 2b Task 7에서 controller가 "developer 해제 시 레이어 삭제"를 지시했는데, 스펙 §5.10("레이어 유지")과 반대였다. 그래서 최종 리뷰에서 되돌렸다.
- **알려진 함정**
  - E2E #22(열 순서 변경)는 가끔 실패한다(flaky). 한 번 다시 돌린다.
  - 이전 실행의 서버가 :4010/:3100을 잡고 있으면 E2E가 실패한다. PID로 종료한다.
  - Next는 이전 경로 DOM을 숨긴 채 남긴다. E2E는 role 기반 locator를 쓴다.
  - `conflict-next-commit`은 다음 contents 읽기에서 소비된다. 그러므로 화면을 띄운 뒤, 저장 직전에 켠다.
  - DataGrid는 행을 가상화한다. 화면 밖 행으로 Tab 이동이 안 될 수 있다(2b에서 수용).
- **2b에서 수용하고 남긴 항목**(필요하면 Plan 3 최종 리뷰에서 함께 본다)
  - members.md의 YAML 앵커, 따옴표 안의 `#`가 있는 flow 목록은 편집을 거부한다.
  - 저장소 생성 시 이름 중복 외 사유의 422도 "이름 중복"으로 보일 수 있다.
  - contents API 반영 지연(생성 직후)은 재시도 5회로만 처리한다.
  - 편집한 flow 목록 안의 구분자 공백이 정리된다(diff가 조금 지저분해짐).

## 7. 이후 계획 (참고)

| Plan | 범위 |
|---|---|
| 4 | GitHub App 전환: UAT+refresh, 설치 토큰 대리 커밋(`Co-authored-by` 기록), installations 기반 저장소 목록. 쓰기 권한 없는 client·business-unit의 REQ 등록 |
| 미정 | 문서 삭제·이동(`superseded_by` 작성) UI(WRITE §2.1) |
