# Plan 2b 인계 문서 — 저장소 생성·골격 초기화·역할 편집

> 새 세션에서 Plan 2b를 바로 시작할 수 있도록 현재 상태, 범위, 규칙, 열린 질문을 정리한다.
> 작성: 2026-12-18. 기준 커밋: `0aeaec5` (main, origin에 push됨). Plan 2a 완료 직후.

## 0. 새 세션에서 이렇게 시작한다

새 세션의 첫 메시지 예시:

```
/superpowers:brainstorming @benggri/project-management/docs/requirements/2026-12-18/01/hand-off-plan2b.md
이 인계 문서대로 Plan 2b를 시작해주세요.
```

진행 순서는 2a와 같다.

1. **brainstorming**
   - 이 문서와 §1의 문서를 읽는다.
   - §5의 열린 질문을 사용자와 정리한다.
   - 요구사항은 이미 `WRITE.md` §5.8~5.10과 §4.4에 있다. 그래서 새 요구사항 문서를 만들지 않는다.
   - 대신 결정된 내용을 `WRITE.md`의 해당 절에 **[사용자-수정 날짜]**로 반영한다.
   - 새로 정할 것이 많으면 `docs/requirements/2026-12-18/01/WRITE-2B.md`를 따로 둔다.
   - builder-check subagent의 검토와 사용자 승인을 받은 뒤 커밋한다.
2. **writing-plans**
   - `docs/superpowers/plans/2026-12-18-write-2b.md`에 작성한다.
   - 형식은 `docs/superpowers/plans/2026-12-17-write-2a.md`를 따른다(Global Constraints, Review Focus, Interfaces 블록).
3. **실행**: 사용자가 이미 **Subagent-driven** 방식을 선택했다. §6의 운영 메모를 참고한다.
4. **마무리**
   - Playwright E2E와 스크린샷을 갱신한다.
   - 최종 리뷰에서 나온 **작은 이슈까지 모두 수정**한다. 2a에서 사용자가 요청한 방식이다.
   - 사용자에게 한국어로 짧게 보고한다. push 전에 묻는다.

## 1. 먼저 읽을 문서

| 문서 | 이유 |
|---|---|
| `docs/requirements/2026-12-17/04/WRITE.md` | **2b 요구사항 원문.** §2 분할, §3 권한, §4.4 브랜치 보호, §4.6 라벨, §5.8 저장소 생성, §5.9 골격 초기화 PR, §5.10 역할 파일 수정 PR, §7 테스트 |
| `docs/superpowers/plans/2026-12-17-write-2a.md` | 2a 계획. Global Constraints와 Review Focus 형식, 이미 만든 인터페이스 |
| `docs/requirements/2026-12-17/04/hand-off-plan2.md` | Plan 2 전체 인계. §3 규칙, §6 GitHub API 메모 |
| `docs/requirements/2026-12-17/01/INIT.md` | §2.1 권한 매트릭스, §4 문서 구조(골격), §5.2 저장소 |
| `docs/requirements/2026-12-17/02/UI.md` | UI 규칙(토큰, 접근성, 한국어 문구) |
| `docs/requirements/2026-12-17/03/CHARTS-GRID.md` | 멤버 표를 DataGrid로 편집하는 경우에 참고 |

## 2. 현재 상태 (Plan 1 + UI + 차트·그리드 + **Plan 2a 완료**)

- **앱 위치**: `application/project-management`. `npm run dev`로 :3001에서 띄운다.
  - worktree를 쓰지 않고 main에서 직접 작업한다(사용자 지시).
  - `application/project-management/AGENTS.md`는 없다. Next API는 `node_modules/next/dist/docs/`에서 확인한다.
- **테스트**: 모두 통과한다.
  - vitest 297개, lint, `tsc --noEmit`, build
  - Playwright E2E 43개(`e2e/dashboard.spec.ts`, `e2e/write.spec.ts`)
  - 스크린샷은 `docs/e2e-test/01~32`. 2b는 **33번부터** 쓴다.
- **2a에서 만든 것**
  - **화면**: 왼쪽 사이드바 + 여러 페이지(`src/app/repos/[owner]/[repo]/layout.tsx`, `components/layout/repo-sidebar.tsx`).
    - `/repos/[owner]/[repo]`: 대시보드
    - `/requests/new`: REQ 등록·대리 작성
    - `/reviews`: 검토 중 목록
    - `/reviews/[id]`: 결정, 의견, 편집
    - `/requirements/[id]/split`: FR/NFR 분리
  - **VcsClient 쓰기 메서드**(`src/lib/vcs/types.ts`):
    - `getBranchHead`, `readFile`, `createBranch`, `deleteBranch`, `commitFiles`(여러 파일 한 커밋, `expectedHeadSha`)
    - `ensureLabels`, `createChangeRequest`, `getChangeRequest`, `updateChangeRequest`, `listReviews`, `reviewChangeRequest`, `mergeChangeRequest`
    - `createConversation`, `updateConversation`, `commentConversation`
    - `getBranchProtection` → `{directCommit, reviewRequired} | "unknown"`
  - **오류**: `VcsConflictError`, `VcsProtectedError`, `VcsMergeConflictError`, `VcsForbiddenError`, `VcsNotFoundError`, `VcsChangeRequestPartialError`, `VcsAuthError`.
  - **라벨**: `PM_LABELS = ["pm:request", "pm:requirement", "pm:members", "pm:init", "pm:direct"]`. `pm:members`, `pm:init`은 2b용으로 이미 정의해 두었다.
  - **쓰기 흐름**(`src/lib/write/`):
    - `requests.ts`, `decide.ts`, `edit.ts`, `split.ts`, `comment.ts`
    - `direct.ts` `commitOrPropose`: 직접 커밋을 시도하고, 보호로 막히면 `pm:direct` PR을 만든다. 아직 화면에서 쓰는 곳은 없고 Plan 3에서 쓴다.
    - `context.ts`: `loadRepoState`(React `cache`), `permissionContext`, `targetProblem`(포크·비기본 브랜치·`pm:` 라벨 없는 PR 거부), `discardBranch`(실패 시 `pm/` 브랜치만 정리), `branchName`, `branchLink`
    - `result.ts` `WriteResult`: `ok` / `conflict` / `protected` / `merge-conflict` / `forbidden` / `invalid` / `partial`, 링크 포함
    - `revalidate.ts` `wroteSomething`
  - **순수 도메인**(`src/lib/pm/`):
    - `okf-write.ts`: `setFields`(모르는 키·주석·본문 보존), `replaceBody`, `createDocument`(undefined 값은 생략), `bodyHash`, `kstIso`
    - `ids.ts` `nextDocId`
    - `permissions.ts`: `can(action, ctx)`. `WriteAction`은 request·requirement·review 계열이다.
    - `members.ts`: `parseMembers`, `reconcileMembers`, `rolesOf`. 항목 형식은 `{login, roles, layers}`.
    - `review.ts`: 배지
  - **역할**: 기본 브랜치의 `members.md`에서만 읽는다(열린 PR 무시). 명단에 없는 사용자는 역할이 없고, 이유는 "역할이 지정되지 않았습니다(members.md에 추가 필요)"로 표시한다. `members.md`가 없으면 쓰기 버튼을 막고 "역할 파일이 필요합니다(골격 초기화)"로 안내한다.
  - **공통 UI**(`src/components/write/`):
    - `write-result.tsx` `WriteResultView`
    - `disabled-reason.tsx` `DisabledReason`: 자식 여러 개가 이유 하나를 공유할 수 있다.
    - `request-form.tsx`: 제어 입력 패턴. 실패해도 입력을 유지한다.
    - MarkdownEditor/MarkdownView
    - Facade: Textarea, Tabs, Sheet, Dialog
  - **Server Action**: 페이지 폴더의 `actions.ts`에 둔다. 성공하거나 쓰기가 일어나면 `revalidatePath("/repos/[owner]/[repo]", "layout")`로 사이드바 개수까지 갱신한다.
  - **대시보드 빈 상태**: `components/dashboard/dashboard-content.tsx:57` `result.kind === "empty"` → "docs/ 골격이 없습니다". 2b의 [골격 초기화 PR 만들기] 버튼이 들어갈 자리다.
- **E2E mock**(`e2e/mock-github/`)
  - `state.ts`: 저장소 상태를 메모리에 둔다. 현재는 **`acme/write`만** 상태를 가진다.
  - `server.ts`
    - 쓰기 엔드포인트가 있다.
    - `GET /user/repos`는 `acme/app`, `acme/empty`, `acme/large`, `acme/write`를 고정으로 돌려준다.
    - 저장소 생성(`POST /user/repos`, `/orgs/{org}/repos`)과 `GET /user/orgs`는 **없다**.
  - `mockControl`: `reset`, `conflict-next-commit`(`{branch?}`), `protect-merge`(`{repo}`)
  - `e2e/helpers.ts`: `loginAs(page, "alice"|"bob"|"carol"|"dave")`. acme/write 기준 역할은 alice owner/admin, bob manager, carol client, dave developer/read다.

## 3. 반드시 지킬 규칙 (2a와 같다)

- **Git**
  - 작성자는 `benggri <benggri@gmail.com>`(설정되어 있음).
  - **`Co-authored-by` 트레일러를 넣지 않는다.**
  - 경로를 명시해서 stage한다.
  - push는 사용자에게 묻고 한다.
- **비밀 정보**: `application/project-management/.env.local`은 **읽지도, 커밋하지도 않는다.**
- **아키텍처**
  - 호스팅 서비스 API는 서버에서만 호출한다.
  - 화면·도메인 코드는 `@/lib/vcs`만 import한다(ESLint가 강제).
  - 중립 이름을 쓴다(`ChangeRequest`, `Conversation`). 새 메서드도 `VcsClient`에 중립 이름으로 추가하고, GitHub 구현은 `src/lib/vcs/github/`에 둔다.
- **데이터**
  - 앱 DB·캐시 없이 매번 GitHub에서 읽는다.
  - 토큰은 서버 쿠키 세션에만 둔다.
  - 권한 판단은 서버(Server Action)에서 같은 `can()`으로 다시 한다.
- **OKF**
  - `type`은 필수다. 앱 필드는 `x-pm-` 접두어를 붙인다.
  - 계층은 폴더로만 표현한다.
  - **모르는 키와 본문을 보존한다**(members.md 편집에서 특히 중요).
- **Next 16**
  - `cacheComponents: true`라서 동적 데이터는 `<Suspense>` 안에 둔다.
  - React 19 폼 액션은 비제어 필드를 초기화한다. 실패해도 입력이 남아야 하는 폼은 제어 상태로 만든다.
- **UI**
  - shadcn base-nova를 쓴다. 링크 버튼은 `render` + `nativeButton={false}`로 만든다.
  - 문구는 한국어로 쓰고, 상태 토큰 색을 쓴다.
  - 진행 중에는 `aria-busy`를 주고 비활성화한다. 낙관적 UI는 쓰지 않는다.
- **중간 실패**: 이미 만든 것은 지우지 않고 무엇까지 됐는지 링크와 함께 보여준다(WRITE §4.5). 예외로, PR도 Issue도 없는 `pm/` 브랜치는 `discardBranch`로 정리한다(2a 최종 리뷰에서 정함).
- **E2E**
  - `npm run test:e2e`를 실행하면 mock(:4010)과 앱(:3100)을 빌드한 뒤 실행한다.
  - 스크린샷은 `shot()`으로 저장소 루트 `docs/e2e-test/`에 찍는다.
  - 커밋할 때는 바뀐 스크린샷만 넣는다. 그 외는 `git restore docs/e2e-test`로 되돌린다.

## 4. Plan 2b 범위 (WRITE §2 표)

| 기능 | WRITE | 요약 |
|---|---|---|
| 저장소 생성 | §5.8 | `/repos/new` 화면을 만든다. 입력은 소유자(본인 + 생성 가능한 조직), 이름, 설명, 공개 범위(기본 비공개). `auto_init` 후 골격을 한 커밋으로 넣는다. 생성자를 `members.md`에 owner로 넣는다. 완료 후 대시보드로 이동한다 |
| 골격 초기화 PR | §5.9 | 빈 상태이거나 `index.md`·`members.md`가 없을 때 [골격 초기화 PR 만들기]를 보여준다. **write 권한만 필요하고 역할은 필요 없다.** 없는 파일만 추가한다. 라벨은 `pm:init`이다. 열린 `pm:init` PR이 있으면 새로 만들지 않고 그 링크를 보여준다 |
| 역할 파일 수정 PR | §5.10 | 대시보드 멤버 섹션에 [역할 편집]을 둔다(owner·manager). 표 편집기에서 역할(여러 개)과 레이어(developer)를 고르고, collaborators 중 명단에 없는 사람을 추가할 수 있다. `x-pm-members`만 바꾼 PR(`pm:members`)을 만든다. 열린 `pm:members` PR이 있으면 그 브랜치에 커밋한다. 병합은 GitHub에서 한다 |
| 브랜치 보호 경고 | §4.4 화면 부분 | 대시보드에 "브랜치 보호로 PR 경유 중" 경고를 표시한다(열린 `pm:direct` PR) |

골격(WRITE §5.8):

```
docs/index.md                         # type: index (필드 이름은 OKF v0.3 확인 [구현자])
docs/members.md                       # type: members, x-pm-members: [{ login: 생성자, roles: [owner] }]
docs/requirements/functional/.gitkeep
docs/requirements/non-functional/.gitkeep
docs/development/epic/.gitkeep
docs/test/.gitkeep
docs/release/.gitkeep
```

**구현 포인트**(2a 코드를 읽고 정리한 것):

- **권한**
  - `permissions.ts`의 `WriteAction`에 다음을 추가한다.
    - `repo.create`: 로그인 사용자. 저장소 역할이 없으므로 `can()` 밖에서 판단할 수도 있다.
    - `skeleton.init`: write만 필요하다.
    - `members.edit`: owner, manager
  - 지금 `can()`은 `!membersKnown`이면 댓글 말고는 모두 막는다(`permissions.ts:37`). **`skeleton.init`은 이 검사보다 앞에서 예외로 처리해야 한다**(WRITE §3).
- **VcsClient 추가 후보**
  - `listCreatableOwners(): Promise<{login, kind: "user"|"org"}[]>`. GitHub `GET /user/orgs`와 조직별 생성 가능 여부를 쓴다.
  - `createRepository(input: {owner, name, description, private}): Promise<RepoSummary>`. GitHub `POST /user/repos` 또는 `/orgs/{org}/repos`에 `auto_init: true`를 준다.
  - 이름 중복(422)은 `VcsConflictError`로 매핑한다.
- **골격 커밋**: 기존 `commitFiles`(여러 파일 한 커밋)를 쓴다. 문서 생성은 `createDocument`를 쓴다.
- **members.md 편집**: `setFields(content, {"x-pm-members": [...]})`로 모르는 키와 본문을 보존한다. 직렬화 형식은 `parseMembers`가 다시 읽을 수 있어야 한다. 단위 테스트로 왕복을 확인한다.
- **열린 PR 재사용**(`pm:init`, `pm:members`)
  - `loadRepoState`나 readDocs의 열린 `pm:` PR 목록에서 라벨로 찾는다.
  - 2a 최종 수정에서 검토 중 목록(`/reviews`)은 `pm:request`/`pm:requirement`만 보이도록 바뀌었다. 그래서 `pm:init`/`pm:members`/`pm:direct`를 어디에 보여줄지 정해야 한다(§5 질문 5).
- **mock 확장**
  - `state.ts`의 상태를 `acme/write` 외 저장소(`acme/empty`, 새로 만든 저장소)로 일반화해야 한다.
  - `POST /user/repos`, `POST /orgs/{org}/repos`(`auto_init`), `GET /user/orgs`를 추가한다.
  - 생성된 저장소가 `GET /user/repos` 목록에 나와야 한다.
  - `pm:direct` 경고 E2E를 위해 열린 `pm:direct` PR을 미리 넣는 `mockControl`이 필요할 수 있다. 화면에서 `commitOrPropose`를 쓰는 곳이 아직 없기 때문이다.
- **E2E 시나리오**(WRITE §7): 저장소 생성, 골격 초기화 PR, 역할 편집 PR. 여기에 더해 다음을 추천한다.
  - 열린 `pm:init`/`pm:members` PR 재사용
  - 권한 없는 사용자(dave, carol)의 비활성 + 이유
  - 이름 중복 오류
  - `pm:direct` 경고 표시

## 5. 열린 질문 (사용자와 정할 것, 중요한 순서)

1. **열린 `pm:members` PR이 있을 때**: WRITE §5.10 [제안]은 "그 브랜치에 커밋"이다. 그런데 그 PR을 다른 사람이 만들었다면 남의 PR에 커밋하게 된다.
   - 안 A: 그대로 커밋한다(제안).
   - 안 B: 열린 PR 링크만 보여주고 편집을 막는다.
   - 안 C: 내 PR을 따로 만든다(충돌 가능).
2. **역할 편집 병합 주체**: WRITE [제안]은 "GitHub에서 병합"이다. 앱 안에서 owner가 승인·병합하게 할지 다시 확인한다. 역할 변경은 권한 변경이다.
3. **생성 가능한 조직 판단**: GitHub는 조직의 "멤버 저장소 생성 허용" 정책을 일반 멤버에게 항상 알려주지 않는다.
   - 안 A: 내가 속한 조직을 모두 보여주고, 생성이 실패(403)하면 이유를 표시한다.
   - 안 B: admin인 조직만 보여준다.
   - `read:org` scope로 가능한 범위를 확인한다.
4. **골격 범위와 `index.md` 필드**: OKF v0.3의 `index.md` 필드(`description`, `okf_version` 등). 그리고 `members.md`가 깨진 경우(파싱 경고) 골격 초기화를 제안할지(§5.9는 "없을 때"만이다).
5. **`pm:init`/`pm:members`/`pm:direct` PR 표시 위치**: 검토 중 목록에 넣을지, 대시보드 경고·멤버 섹션에만 둘지, 사이드바 개수에 포함할지.
6. **저장소 생성 직후 상태**
   - 생성 직후 GitHub 반영 지연(새 저장소 contents 조회 404)을 재시도로 처리할지.
   - 생성은 됐지만 골격 커밋이 실패하면 어떻게 할지. 저장소는 남기고 대시보드의 [골격 초기화 PR]로 유도하는 것을 제안한다.
7. **역할 편집기 형태**: DataGrid를 쓸지, 단순한 표 + 체크박스를 쓸지. 레이어 값 목록을 어디서 올지(기존 문서의 `x-pm-layer` 값 / 고정 목록).

## 6. Subagent-driven 운영 메모 (2a에서 배운 것)

- **작업 공간**: SDD 작업 공간은 `.superpowers/sdd/<plan>/`(git-ignored)이다. 원장 `progress.md`에 Ruling, 미룬 작은 이슈, 태스크별 완료 줄을 남긴다.
  - 2a 작업 공간은 끝난 뒤 지웠다.
- **모델**
  - implementer: `general-purpose`, sonnet급, **background 모드**
    - sync 모드는 수정 라운드에서 같은 에이전트를 다시 쓸 수 없다.
    - 수정 지시는 `write_agent`로 보낸다.
  - reviewer: sonnet급, sync
  - 최종 전체 리뷰: opus급. 2a에서 Important 7건을 찾았다.
- **dispatch에 넣을 것**
  - "이전 태스크 인터페이스"를 짧게 적는다.
  - "E2E 스크린샷은 자기 번호만 커밋, 나머지는 `git restore docs/e2e-test`"를 명시한다.
- **알려진 함정**
  - E2E #22(열 순서 변경)는 가끔 실패한다(flaky). 한 번 다시 돌린다.
  - Next는 이전 경로 DOM을 숨긴 채 남긴다. E2E는 role 기반 locator를 쓴다.
  - `conflict-next-commit`은 SHA로 지정한 다음 contents 읽기에서 소비된다. 그러므로 편집 화면을 띄운 뒤, 저장 직전에 켠다.
  - mock의 병합된 PR은 파일 목록을 스냅샷으로 유지한다(실제 GitHub과 같다).
- **2a에서 남긴 작은 항목**(필요하면 2b 최종 리뷰에서 함께 본다)
  - PR 생성 요청이 시간 초과됐지만 실제로는 만들어진 드문 경우, 브랜치를 지울 수 있다(기존 동작, 가능성 낮음).
  - 일부 E2E가 mock 주소 `localhost:4010`을 하드코딩한다.
  - 번호 재지정 안내는 단위 테스트로만 확인한다.

## 7. 이후 계획 (참고)

| Plan | 범위 |
|---|---|
| 3 | Epic/Story/Task/OPS 생성·할당, 상태 전이 권한, TEST/BUG, RELEASE 작성, 역할별 첫 화면, 문서 상세 화면, **칸반식 행 드래그**. 드래그는 화면 상태만 바꾸고 **저장 버튼**을 눌러야 커밋한다. 여러 카드를 한 번에 저장하고 저장 전에는 취소할 수 있다. `commitOrPropose`(`FileChange[]`)를 그대로 쓴다 |
| 4 | GitHub App 전환: UAT+refresh, 설치 토큰 대리 커밋, installations 기반 저장소 목록 |
