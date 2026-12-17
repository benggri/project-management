# Project Management — 쓰기 기능 요구사항 (Plan 2)

> 상태: 초안 v1 (2026-12-17) · 상위 문서: [01/INIT.md](../01/INIT.md) §2.1, §3, §4, §5.2, §5.4, §5.5 · 인계: [hand-off-plan2.md](./hand-off-plan2.md)
> 표기: **[결정]** 요청자가 정한 사항(INIT에서 이미 결정) · **[제안]** 작성자가 정한 사항(이의 있으면 수정) · **[구현자]** 구현자가 정할 사항
> 이 문서는 사용자 부재(autopilot) 중에 작성했다. hand-off §5의 열린 질문 1~6은 작성자가 **[제안]**으로 정했다. 7은 아직 사용자 확인이 필요하다(§9).

## 1. 목적과 배경

- 지금 앱은 읽기 전용이다. 이해관계자가 **요청을 남기고**, 관리자가 **승인·반려**하고, 중간 관리자가 **FR/NFR로 분리**하는 흐름(INIT §3 1~3단계)을 앱 안에서 끝낼 수 있게 한다.
- 모든 결과는 대상 저장소의 `docs/` 문서와 PR·Issue로 남는다. 앱에는 상태를 저장하지 않는다(INIT §1.2).

### 1.1 성공 기준

- client가 앱에서 REQ를 등록하면 REQ 문서 PR과 Issue가 생기고 서로 링크된다. 대시보드에 그 REQ가 "검토 중"으로 바로 보인다.
- owner가 REQ를 수락하면 PR이 병합되고 REQ가 `accepted`가 된다.
- manager가 수락된 REQ에서 FR/NFR 여러 개를 한 화면에서 만들면 문서마다 PR이 하나씩 생긴다.
- owner가 FR/NFR을 승인하면 `x-pm-review`·`verified`가 커밋되고 병합된다. 반려하면 PR이 열린 채 `changes-requested`가 된다.
- 두 사람이 같은 문서를 동시에 고치면 나중 사람의 저장이 거부되고 "다시 불러오기" 안내가 나온다. 아무 내용도 덮어쓰지 않는다.
- 새 저장소를 만들면 `docs/` 골격이 함께 생기고 대시보드가 빈 상태 없이 열린다.

### 1.2 안티 목표

- 앱이 GitHub 권한을 넘어서 동작하는 것(INIT §2.1). 버튼이 눌리는데 GitHub에서 403이 나는 것도 실패로 본다. 미리 비활성화하고 이유를 표시한다.
- 앱이 모르는 front-matter 키나 본문 서식을 쓰기 과정에서 잃어버리는 것
- 동시 수정 시 남의 변경을 조용히 덮어쓰는 것
- 같은 문서 ID가 저장소에 두 개 생기는 것
- 앱 DB·세션에만 존재하는 "작성 중" 상태(새로고침하면 사라지는 저장되지 않은 결과를 성공처럼 보이게 하는 것)
- 화면·도메인 코드에 "PR", "Issue 번호" 같은 GitHub 용어가 들어가는 것(NFR-6). 화면 문구는 예외로, 사용자에게는 "PR"·"Issue"로 보여도 된다 **[제안]**.

## 2. 범위와 분할

**[제안]** 범위가 커서 계획을 둘로 나눈다. 각 계획은 단독으로 동작·테스트 가능하다.

| 계획 | 범위 |
|---|---|
| **2a** | 쓰기 기반(§4), 열린 `pm:` 변경 요청 읽기(§5.1), 화면 구조 확장(§6.1), REQ 등록·수정(§5.2), REQ 수락·반려(§5.3), FR/NFR 분리(§5.4), FR/NFR 승인·반려·수정(§5.5), 의견(§5.6), 승인 이후 변경 표시(§5.7) |
| **2b** | 저장소 생성(§5.8), 골격 초기화 PR(§5.9), 역할 파일 수정 PR(§5.10), 브랜치 보호 시 PR 경유 표시(§4.4의 화면 부분) |

### 2.1 제외 (Plan 3 이후)

- 상태 변경·할당·Epic/Story/Task/OPS 생성·TEST/BUG/RELEASE 작성(직접 커밋 대상) — Plan 3. 단 직접 커밋 기반(`commitFiles`, 브랜치 보호 감지)은 2a에서 만들어 둔다.
- 문서 상세 화면, 병합된 문서에 대한 Issue 댓글 화면 — Plan 3. 2a는 "검토 중" 문서의 의견만 다룬다.
- 칸반식 행 드래그(CHARTS-GRID D1, 사용자 확인 완료) — Plan 3.
- 설치 토큰 대리 커밋, `Co-authored-by` 기록 — Plan 4(INIT §5.4).
- 문서 삭제·이동(`superseded_by` 작성) UI.

## 3. 역할과 권한

INIT §2.1 매트릭스를 그대로 따른다. 이 계획에서 쓰는 행만 다시 적는다.

| 행위 | 역할 | GitHub 권한 |
|---|---|---|
| REQ 등록(새 REQ) | client, business-unit, owner, manager, developer, qa (INIT "REQ 등록 요청") | write |
| REQ 수정 | client, business-unit, owner, manager (INIT "REQ 작성·수정"), 그리고 검토 중인 자기 REQ의 작성자 **[제안]** | write |
| REQ 대리 작성(`x-pm-requested-by` 입력) | owner, manager | write |
| 검토 중 문서에 의견 | stakeholder 제외 전부 | read **[제안]** (아래 참고) |
| REQ 수락·반려 | owner **[제안]** (INIT §3-1 "관리자") | write |
| FR/NFR 분리·수정 | manager | write |
| FR/NFR 승인·반려 | owner | write |
| 저장소 생성 | 로그인 사용자 누구나 | 개인 계정 또는 조직의 저장소 생성 권한 |
| 골격 초기화 PR, 역할 파일 수정 PR | owner, manager | write |

- **[결정]** 역할은 `docs/members.md`, GitHub 권한은 `getRepository().permission`으로 판단한다. 둘 다 충족해야 버튼이 활성화된다. 하나라도 부족하면 버튼은 보이되 비활성화하고 이유를 툴팁·보조 텍스트로 표시한다(예: "owner 역할이 필요합니다", "저장소 쓰기 권한이 없습니다").
- **[제안]** 서버(Server Action)에서도 같은 판단 함수로 다시 검사한다. 화면 검사는 편의일 뿐이다.
- **[제안]** 의견: GitHub는 read 권한으로 Issue 댓글을 쓸 수 있지만, PR 리뷰 댓글은 공개 저장소가 아니면 read 권한으로 쓸 수 없는 경우가 있다. 앱은 시도하고, GitHub가 403을 주면 "권한이 없어 의견을 남길 수 없습니다"로 표시한다.
- **[제안]** members.md가 없거나 깨진 저장소(역할 판단 불가)에서는 write 권한자를 모두 owner·manager로 취급하지 않는다. 쓰기 버튼을 비활성화하고 "역할 파일이 필요합니다(골격 초기화)"로 안내한다. 예외: 골격 초기화 PR(§5.9)은 write 권한만으로 허용한다.
- 권한 판단은 I/O 없는 순수 함수(`lib/pm/permissions.ts` 등)로 만든다. 입력: 역할 목록, 중립 권한 등급, 행위, (필요 시) 문서 상태.

## 4. 쓰기 기반

### 4.1 `VcsClient` 쓰기 메서드 **[제안]**

중립 이름으로 `lib/vcs/types.ts`에 추가한다. 정확한 시그니처는 **[구현자]**. 필요한 개념:

| 중립 개념 | 용도 | GitHub 구현 예 |
|---|---|---|
| `createBranch(repo, name, fromSha)` | 변경 요청용 브랜치 | git refs |
| `commitFiles(repo, branch, { message, files: [{ path, content, baseBlobSha \| null }] , expectedHeadSha? })` | 여러 파일을 한 커밋으로. 파일마다 기준 blob SHA로 충돌 검사 | Git Data API(trees·commits) 또는 GraphQL `createCommitOnBranch`(`expectedHeadOid`) |
| `readFile(repo, ref, path)` → `{ content, blobSha } \| null` | 편집 전 최신본과 기준 SHA | contents API |
| `createChangeRequest(repo, { head, base, title, body, labels })` → `ChangeRequest` | PR 생성 | pulls + issues labels |
| `listOpenChangeRequests(repo)` / 읽기에 포함 | 열린 `pm:` 변경 요청(§5.1) | GraphQL |
| `getChangeRequest(repo, id)` | 검토 화면 | pulls |
| `mergeChangeRequest(repo, id, { expectedHeadSha })` | 승인·수락 | pulls merge (`sha`) |
| `reviewChangeRequest(repo, id, { verdict: "approve" \| "request-changes" \| "comment", body })` | 반려 의견, GitHub 승인 리뷰 | pull reviews |
| `createConversation(repo, { title, body, labels })` → `Conversation` | REQ용 Issue | issues |
| `updateConversation`, `commentConversation`, `closeConversation(reason)` | 링크 갱신, 의견, 반려 시 닫기 | issues |
| `ensureLabels(repo, labels)` | `pm:*` 라벨 없으면 생성 | labels |
| `getBranchProtection(repo, branch)` → `{ directCommit: boolean, reviewRequired: boolean } \| "unknown"` | 직접 커밋·병합 가능 여부 | branch protection / rules (권한 없으면 `unknown`) |
| `createRepository({ owner, name, private, description })`, `listCreatableOwners()` | 2b 저장소 생성 | `POST /user/repos`, `/orgs/{org}/repos`, `/user/orgs` |

- `ChangeRequest`: `{ id(문자열), url, title, state: "open" | "merged" | "closed", headBranch, headSha, author, labels, changedPaths, mergeable: boolean | null }`. 필드 이름에 `number`를 쓰지 않는다. GitHub 구현에서 `id`는 PR 번호 문자열이다.
- `Conversation`: `{ id, url, state }`.
- 오류는 중립 클래스로 바꾼다. 기존 `VcsAuthError`(401), `VcsForbiddenError`(403)에 추가: **`VcsConflictError`**(기준 SHA 불일치·경로 이미 존재·head 이동), **`VcsProtectedError`**(브랜치 보호로 직접 커밋·병합 거부), `VcsNotFoundError` 필요 시.
- GitHub 쓰기 요청은 사용자 토큰으로만 한다(INIT §5.4).

### 4.2 front-matter 쓰기

- **[결정]** 모르는 키를 보존한다. **[제안]** `yaml` 패키지의 `Document` API(`parseDocument` → 필요한 키만 `set` → `toString`)로 front-matter를 고쳐, 키 순서·주석·다른 키의 서식을 유지한다. 본문은 바이트 그대로 둔다(줄바꿈 형식 포함).
- 새 문서는 정해진 키 순서로 만든다: `type`, `title`, `x-pm-status`, 그 외 `x-pm-*`.
- 이 변환은 I/O 없는 순수 함수(`lib/pm/okf-write.ts` 등)이고 단위 테스트로 "모르는 키·주석 보존", "본문 불변"을 검증한다.

### 4.3 충돌 처리 **[결정]**

- 편집 화면은 읽을 때 받은 `blobSha`를 폼에 숨겨 보낸다. 저장할 때 현재 blob SHA와 다르면 저장하지 않고 "다른 사람이 먼저 수정했습니다. 최신 내용을 불러온 뒤 다시 저장하세요."와 **[다시 불러오기]** 버튼을 보여준다. 입력하던 본문은 화면에 그대로 남겨(복사할 수 있게) 잃지 않는다 **[제안]**.
- 승인·수락 병합은 검토 화면을 열 때의 PR head SHA를 함께 보낸다. 그사이 커밋이 추가되었으면 병합하지 않고 같은 안내를 한다.

### 4.4 브랜치 보호 **[결정]**

- 직접 커밋(Plan 3 대상)이 브랜치 보호로 거부되면, 같은 변경으로 브랜치 + PR(`pm:direct` 라벨)을 만들고 "브랜치 보호로 PR 경유 중" 경고를 남긴다. 2a는 이 동작을 `commitFiles` 상위 함수와 테스트로 만든다. 대시보드 경고 표시는 2b.
- **[제안]** 보호 여부를 미리 조회할 수 있으면(admin) 먼저 조회하고, 조회할 수 없으면(`unknown`) 시도한 뒤 오류로 판단한다.

### 4.5 쓰기 진입점 **[제안]**

- **Server Action**을 쓴다. Next 기본 Origin 검사로 CSRF를 막고, 폼이 JS 없이도 제출된다. 구현 전 `node_modules/next/dist/docs/`에서 현재 API(`useActionState`, `revalidatePath`/`refresh`, `redirect`)를 확인한다.
- 낙관적 UI는 쓰지 않는다. 버튼은 진행 중 표시(`aria-busy`, 비활성화) 후 결과 화면으로 이동하거나 결과 메시지를 보여준다. 결과는 매번 GitHub에서 다시 읽은 것만 보여준다.
- 세션 만료(401)는 기존 `withVcs`와 같은 방식으로 `/api/auth/session-expired`로 보낸다.
- 한 행위가 여러 API 호출로 이루어질 때(예: 브랜치 → 커밋 → PR → Issue → 링크) 중간에 실패하면 **이미 만든 것은 지우지 않고**, 무엇까지 되었는지와 링크를 보여준다 **[제안]**. 다시 시도하면 이어서 진행하는 것은 범위 밖이다(사용자가 GitHub에서 정리).

### 4.6 라벨 **[제안]**

| 라벨 | 붙는 곳 |
|---|---|
| `pm:request` | REQ PR, REQ Issue(INIT §5.5 결정) |
| `pm:requirement` | FR/NFR PR |
| `pm:members` | 역할 파일 수정 PR(2b) |
| `pm:init` | 골격 초기화 PR(2b) |
| `pm:direct` | 브랜치 보호로 우회한 직접 커밋 PR |

- 라벨이 저장소에 없으면 처음 쓸 때 만든다. 라벨 생성 권한이 없어 실패하면 라벨 없이 진행하지 않고 오류를 보여준다(라벨이 없으면 열린 변경 요청 읽기에서 빠지기 때문이다).
- 브랜치 이름: `pm/<문서ID 소문자>-<짧은 무작위>` (예: `pm/req-012-x7k2`) **[제안]**.

## 5. 기능

### 5.1 열린 `pm:` 변경 요청 읽기 **[결정]**

- 대시보드 문서 수집에서 §4.6 라벨이 붙은 열린 PR을 함께 읽는다. PR당 변경 파일은 최대 20개까지만 읽고 넘으면 경고 **[제안]**.
- **[제안]** "같은 GraphQL 요청"(INIT §5.3 결정)은 **본문 읽기를 같은 배치로 묶는다**는 뜻으로 해석한다. 변경 파일 경로는 PR 목록을 받아야 알 수 있으므로 한 번의 왕복으로는 불가능하다. 순서:
  1. GraphQL 1회: 라벨별 열린 PR 목록 + 각 PR의 head SHA·변경 파일 경로·작성자·라벨.
  2. 기존 본문 배치 쿼리(100개 단위)에 기본 브랜치 경로와 함께 `"<headSha>:<path>"` 항목을 추가해 같이 읽는다.
  - 열린 `pm:` PR이 없으면 1번은 빈 결과라 본문 배치는 지금과 같다. 화면당 호출 수는 1회 늘어난다(NFR-2 "약 3회" 안).
- 열린 PR에만 있는 문서(새 REQ·FR)는 문서 그래프에 **"검토 중"** 표시와 함께 추가한다. 기본 브랜치에도 있는 문서는 기본 브랜치 내용을 기준으로 하고 "변경 검토 중" 표시와 PR 링크만 단다 **[제안]**.
- 한 문서가 여러 열린 PR에 걸려 있으면 경고 목록에 표시한다.
- 스냅샷 캐시 키에 열린 PR들의 head SHA를 포함한다(기존 `repo@sha` 캐시가 PR 변경을 놓치지 않도록) **[구현자]** 방식.
- 추적표·차트·파이프라인 수치는 지금처럼 문서 상태로 센다. 열린 PR에만 있는 새 문서도 같은 규칙으로 센다(새 REQ는 `draft`, 새 FR/NFR은 `in-review`) **[제안]**.
- **[제안]** 파이프라인 REQ 카드는 `rejected` REQ를 수에서 빼고 보조 설명에 `반려 n`을 표시한다. 검토 중(`draft`) REQ는 수에 넣고 보조 설명에 `검토 중 n`을 표시한다. 기존 fixture에는 `rejected` REQ가 없어 현재 E2E 수치는 바뀌지 않는다.
- 추적표의 행은 지금처럼 FR/NFR 단위다. REQ는 행이 아니므로 열린 REQ는 "검토 중" 목록(§6.3)과 파이프라인 수치로만 보인다.

### 5.2 REQ 등록·수정 (권한은 §3)

**새 REQ 화면** `/repos/[owner]/[repo]/requests/new`

- 입력: 제목(필수, 100자 이하), 본문(마크다운, 미리보기), owner·manager에게만 **"대리 작성"** 체크 + 요청자(자유 텍스트, 체크 시 필수) → `x-pm-requested-by`.
- 처리 순서 **[제안]**:
  1. 다음 REQ 번호를 정한다(§5.11).
  2. 기본 브랜치 HEAD에서 브랜치를 만들고 `docs/requirements/REQ-NNN-<slug>.md`를 커밋한다.
  3. Issue를 만든다(`pm:request`, 제목 `[REQ-NNN] 제목`, 본문 = 요약 + 문서 경로 + 대리 작성이면 요청자).
  4. REQ 문서에 `x-pm-issue: <Issue URL>`을 넣은 두 번째 커밋(같은 브랜치).
  5. PR을 만든다(`pm:request`, 본문에 Issue 링크 `Refs <issue url>`). Issue 본문에도 PR 링크를 추가한다.
  - 2~4를 "Issue 먼저 만들고 문서는 한 번에 커밋"으로 바꿔도 된다 **[구현자]**. 결과(문서 1개, PR 1개, Issue 1개, 서로 링크)만 같으면 된다.
- REQ 문서 형식:

  ```yaml
  ---
  type: requirement
  title: 소셜 로그인
  x-pm-status: draft
  x-pm-author: alice                 # 작성한 GitHub login
  x-pm-requested-by: 영업팀 김OO      # 대리 작성일 때만
  x-pm-issue: https://github.com/acme/app/issues/12
  ---
  (본문)
  ```

- slug: 제목에서 ASCII 영숫자만 소문자·하이픈으로. 남는 것이 없으면(한글 제목) slug 없이 `REQ-NNN.md` **[제안]**.
- 완료 후 검토 화면(§6.2)으로 이동한다.

**REQ 수정**

- 열린 PR이 있는 REQ: 검토 화면의 [수정]으로 같은 PR 브랜치에 커밋한다(blob SHA 충돌 검사). 작성자 본인, owner, manager가 할 수 있다 **[제안]**.
- 병합된 REQ 수정: 새 브랜치 + 새 PR(`pm:request`)로 만든다. 기존 Issue를 그대로 쓴다(새 Issue를 만들지 않는다). 상태는 바꾸지 않는다 **[제안]**.
- **수정 PR의 검토** **[제안]**: 기본 브랜치에 이미 있는 문서를 고치는 PR(이하 "수정 PR")은 검토 화면에서 버튼이 다르다.
  - **[변경 수락]** (owner): 상태는 그대로 두고 `x-pm-review`를 새 결과(`result: accepted`, 새 `at`·`by`)로 바꿔 커밋한 뒤 병합한다.
  - **[변경 반려]** (owner): 의견(필수)을 PR 리뷰로 남기고 PR을 **닫는다**. 문서는 바뀌지 않는다(기본 브랜치의 기존 결정이 유지된다).
  - 이미 수락된 REQ를 수정 PR로 `rejected`로 바꾸는 일은 없다. REQ 자체를 철회하는 흐름은 범위 밖이다.
  - 수정 PR 여부는 "PR이 바꾸는 문서 경로가 기본 브랜치에 이미 있는가"로 판단한다.

### 5.3 REQ 수락·반려 (owner)

- **수락**: PR 브랜치에 `x-pm-status: accepted`와 `x-pm-review`(§5.5 형식, `result: accepted`)를 커밋한 뒤 병합한다. Issue에 "수락됨" 댓글을 남기고 열어 둔다(이후 대화 공간) **[제안]**.
- **반려**: 의견(필수)을 받아 `x-pm-status: rejected` + `x-pm-review`(`result: rejected`)를 커밋하고 **병합한다**. Issue에 반려 사유 댓글 후 "not planned"로 닫는다 **[제안]**.
  - 이유: 반려 기록도 `docs/`가 기준이어야 한다(INIT §1.1 SSOT). PR을 닫기만 하면 기록이 저장소 문서에 남지 않는다.
- 병합 실패 처리는 §5.5와 같다.

### 5.4 FR/NFR 분리 (manager)

**분리 화면** `/repos/[owner]/[repo]/requirements/[id]/split` — `accepted` REQ에서만 진입.

- 원본 REQ 본문을 왼쪽(넓은 화면) 또는 위(좁은 화면)에 읽기 전용으로 보여준다.
- 항목 행을 추가·삭제하며 여러 개를 한 번에 작성한다. 행마다: 유형(FR/NFR), 제목, 본문(마크다운+미리보기).
- **[제안]** 제출하면 문서마다 브랜치 + PR(`pm:requirement`)을 **순서대로** 만든다. 결과 화면에 항목별 성공·실패와 PR 링크를 보여준다. 일부가 실패해도 성공한 PR은 그대로 둔다.
- FR/NFR 문서 형식(INIT §4.2 기준):

  ```yaml
  ---
  type: functional-requirement        # 또는 non-functional-requirement
  title: 카카오 로그인
  x-pm-status: in-review
  x-pm-author: hong
  x-pm-requirement: /requirements/REQ-001-social-login.md
  x-pm-issue: https://github.com/acme/app/issues/12   # 원본 REQ의 Issue를 그대로 쓴다
  ---
  ```

- **[제안]** 새 FR/NFR은 `draft`가 아니라 `in-review`로 만든다. PR이 열리는 순간 검토가 시작되기 때문이다. `draft`는 앱 밖에서 만든 문서용으로 남긴다.
- **[제안]** 원본 REQ 문서는 고치지 않는다. REQ → FR/NFR 링크는 FR의 `x-pm-requirement`에서 역으로 계산한다(이미 그래프가 하는 일). 이유: 분리마다 REQ PR을 하나 더 만들면 검토할 것이 늘고, 기본 브랜치에 직접 커밋하면 브랜치 보호와 부딪힌다.
- **[제안]** FR/NFR마다 Issue를 새로 만들지 않는다. 의견은 검토 중엔 PR, 병합 후엔 원본 REQ의 Issue로 모은다.
- 경로: `docs/requirements/functional/FR-NNN-<slug>.md`, `docs/requirements/non-functional/NFR-NNN-<slug>.md`(INIT §4).

### 5.5 FR/NFR 승인·반려·수정 (승인·반려: owner, 수정: manager)

- **승인** **[결정]**: PR 브랜치에 아래를 커밋한 뒤 병합한다.

  ```yaml
  x-pm-status: approved
  x-pm-change-request: https://github.com/acme/app/pull/34   # [제안] 병합 후에도 PR을 찾을 수 있게
  x-pm-review:
    result: approved                 # approved | changes-requested (REQ: accepted | rejected)
    by: kim
    at: 2026-12-17T10:00:00+09:00
    comment: 카카오·네이버 우선       # 선택
    body-hash: sha256:…              # [제안] §5.7
  verified:                          # 기존 항목은 보존하고 뒤에 추가
    - by: human:kim
      at: 2026-12-17T10:00:00+09:00
  ```

  - `at`은 KST 오프셋(`+09:00`) ISO 문자열 **[제안]**.
  - `verified`의 정확한 필드 이름은 OKF v0.3 사양을 확인해 맞춘다 **[구현자]**(INIT §4.2).
- **반려** **[결정]**: 의견(필수)을 PR 리뷰(`request-changes`, 작성자 본인 PR이면 `comment`)로 남기고, `x-pm-status: changes-requested` + `x-pm-review`(`result: changes-requested`)를 PR 브랜치에 커밋한다. PR은 닫지 않는다.
- **수정 후 재검토**: manager가 검토 화면에서 본문을 고치면 같은 PR 브랜치에 커밋하고 `x-pm-status`를 `in-review`로 되돌린다. `x-pm-review`는 지우지 않는다(마지막 결과 기록) **[제안]**.
- **병합이 막힐 때** (hand-off §5-2) **[제안]**:
  1. 승인 커밋을 먼저 넣고 병합을 시도한다.
  2. 브랜치 보호(필수 리뷰·필수 체크 등)로 병합이 거부되면, 승인자가 PR 작성자가 아니면 GitHub 승인 리뷰(`approve`)를 남기고 다시 병합을 시도한다.
  3. 그래도 막히면 문서는 `approved` 상태로 PR에 남기고, 화면에 "승인했지만 브랜치 보호 때문에 병합하지 못했습니다. GitHub에서 병합하세요." + PR 링크를 보여준다. 대시보드에는 "승인됨 · 병합 대기"로 표시한다.
  - 이유: 앱은 GitHub 권한을 넘어서지 않는다(INIT §2.1). 보호 규칙을 우회하지 않는다.
- **병합 방식** **[제안]**: squash를 우선하고, 저장소가 허용하지 않으면 merge commit → rebase 순으로 고른다. 병합 후 브랜치를 지운다.
- 병합 충돌(`mergeable: false`)이면 "기본 브랜치와 충돌합니다. GitHub에서 해결하세요."를 보여준다.

### 5.6 의견 **[결정]**

- 검토 화면에서 의견을 남기면 PR 리뷰 댓글(`comment`)로 보낸다. `docs/`에는 기록하지 않는다.
- 검토 화면에 PR의 기존 리뷰·댓글을 시간순으로 보여준다(작성자, 시각, 본문 마크다운) **[제안]**.
- 병합된 문서의 Issue 댓글 화면은 Plan 3 문서 상세 화면에서 만든다(§2.1).

### 5.7 승인 이후 변경 표시 **[결정]**

- **[제안]** 승인할 때 본문(front-matter 제외, 줄바꿈 `\n` 정규화, 앞뒤 공백 제거)의 SHA-256을 `x-pm-review.body-hash`에 넣는다.
- 읽을 때 `x-pm-status: approved`인데 현재 본문 해시가 다르면 "마지막 변경 전에 승인됨" 배지(warning 톤)를 표시하고, 주의 카드의 "승인 대기"에 포함한다. `body-hash`가 없는 문서(앱 밖에서 승인)는 판단하지 않는다.
- 이유: 커밋 이력을 파일마다 조회하지 않고(NFR-2) 순수 함수로 판단할 수 있다. front-matter만 바뀐 경우(상태·링크)는 재승인 대상이 아니다.
- 재승인 흐름(병합된 문서를 다시 PR로 올리기)은 §5.2 "병합된 REQ 수정"과 같은 방식으로 FR/NFR에도 적용한다: manager가 수정하면 새 PR이 생기고 `in-review`가 된다 **[제안]**. 단, 병합된 FR/NFR 수정 진입점은 문서 상세 화면이 없으므로 Plan 3에서 만든다. 2a는 표시까지만 한다.

### 5.8 저장소 생성 (2b)

- `/repos/new`. 입력: 소유자(본인 계정 + `listCreatableOwners()`의 조직), 이름, 설명, 공개 범위.
- **[제안]** 공개 범위 기본값은 **비공개**. 템플릿은 쓰지 않는다. `auto_init`으로 기본 브랜치를 만든 뒤 골격을 한 커밋으로 넣는다(새 저장소라 보호 규칙이 없다).
- **[제안]** 생성자를 `members.md`에 `owner`로 넣는다. 다른 사람은 GitHub collaborator 초대와 역할 파일 수정(§5.10)으로 추가한다. collaborator 초대 UI는 범위 밖.
- 완료 후 그 저장소 대시보드로 이동한다.
- 골격(INIT §4) **[제안]**:

  ```
  docs/index.md                         # type: index, description, okf_version
  docs/members.md                       # type: members, x-pm-members: [{ login: 생성자, roles: [owner] }]
  docs/requirements/functional/.gitkeep
  docs/requirements/non-functional/.gitkeep
  docs/development/epic/.gitkeep
  docs/test/.gitkeep
  docs/release/.gitkeep
  ```

  `docs/requirements/`는 하위 폴더가 있으므로 `.gitkeep`이 필요 없다. `index.md` 필드 이름은 OKF v0.3을 확인해 맞춘다 **[구현자]**.

### 5.9 골격 초기화 PR (2b)

- 대시보드가 "docs/ 골격 없음" 빈 상태일 때와, `index.md`·`members.md` 중 하나라도 없을 때 "골격 초기화 PR 만들기" 버튼을 보여준다(write 권한 필요, 역할 불필요 §3).
- 없는 파일만 추가한다. 이미 있는 파일은 건드리지 않는다. `members.md`를 새로 만들 때는 현재 사용자를 `owner`로 넣는다.
- 라벨 `pm:init`. 이미 열린 `pm:init` PR이 있으면 새로 만들지 않고 그 PR 링크를 보여준다.

### 5.10 역할 파일 수정 PR (2b, owner·manager)

- 대시보드 멤버 섹션에 [역할 편집]. 표 형식 편집기: 멤버마다 역할(여러 개), 레이어(developer일 때). collaborators 중 역할 파일에 없는 사람을 추가할 수 있다.
- 저장하면 `members.md`의 `x-pm-members`만 바꾼 PR(`pm:members`)을 만든다. 모르는 키와 본문은 보존한다(§4.2). 이미 열린 `pm:members` PR이 있으면 그 브랜치에 커밋한다 **[제안]**.
- 병합은 GitHub에서 한다(앱에 역할 파일 승인 흐름은 없다) **[제안]**. 이유: 역할 변경은 권한 변경이라 사람이 PR을 직접 확인하는 편이 안전하다.

### 5.11 문서 ID 채번 (hand-off §5-1) **[제안]**

- **안 A 변형**을 쓴다. 다음 번호 = max(기본 브랜치의 같은 유형 ID, **열린 `pm:` PR 안의 같은 유형 ID**) + 1. 3자리 0 채움(`REQ-001`), 999 넘으면 자릿수를 늘린다.
- 파일을 커밋할 때 대상 경로에 이미 파일이 있으면(`baseBlobSha: null`인데 존재) `VcsConflictError` → 번호를 다시 계산해 최대 3번 재시도한다.
- 병합 직전에 기본 브랜치를 다시 읽어 같은 ID가 다른 경로로 생겼는지 확인한다. 겹치면 PR 브랜치에서 파일 이름과 Issue 제목의 번호를 다음 번호로 바꾸는 커밋을 넣은 뒤 병합한다. 바뀐 번호를 결과 메시지에 보여준다.
- 기존 그래프의 "중복 ID" 경고(있다면)는 그대로 둔다. 앱 밖에서 생긴 중복은 경고만 한다.
- 검토한 안 B(병합 시점 확정)를 고르지 않은 이유: 검토 중인 문서에 ID가 없으면 대시보드·추적표·분리 화면에서 가리킬 이름이 없다.

## 6. 화면

### 6.1 화면 구조 (hand-off §4.3) **[제안]**

UI.md 결정 B(한 페이지 + 섹션 내비)를 **왼쪽 사이드바 + 여러 페이지**로 확장한다. 페이지가 3개 이상이 되어 UI.md §5에서 예고한 조건이 된다.

```
┌───────────────────────────────────────────────────────────────────────┐
│ ▣ 프로젝트 관리   저장소 / acme/app                 [◐] @alice [로그아웃] │
├──────────────┬────────────────────────────────────────────────────────┤
│ 대시보드      │                                                        │
│ 검토 중  (3)  │   (페이지 본문)                                         │
│ 새 요청       │                                                        │
│ ──────────   │                                                        │
│ 저장소 목록   │                                                        │
└──────────────┴────────────────────────────────────────────────────────┘
```

- 사이드바 항목: 대시보드, 검토 중(열린 `pm:` PR 수 배지), 새 요청(권한 없으면 비활성 + 이유). `<nav aria-label="저장소 메뉴">`, 현재 페이지 `aria-current="page"`.
- 대시보드 안의 섹션 내비(차트·추적표·경고·멤버)는 그대로 둔다.
- 768px 미만에서는 사이드바를 헤더의 메뉴 버튼(Sheet)으로 접는다.
- 대시보드 추적표·작업 목록에서 "검토 중" 행은 검토 화면으로 링크한다.

### 6.2 검토 화면 `/repos/[owner]/[repo]/reviews/[id]`

```
REQ-012 소셜 로그인                       ○검토 중   PR ↗  Issue ↗
작성 alice · 요청자 영업팀 김OO · 2026-12-17 10:00
───────────────────────────────────────────────────────────────
(본문 미리보기)                                          [수정]
───────────────────────────────────────────────────────────────
의견 3건
  bob · 10:20  카카오만 먼저 하면 어떨까요
  ...
[의견 입력                                   ] [의견 남기기]
───────────────────────────────────────────────────────────────
[수락]  [반려…]            ← REQ: owner / FR·NFR: [승인] [반려…]
```

- `[id]`는 중립 `ChangeRequest.id`다.
- 버튼은 §3 규칙에 따라 비활성화하고 이유를 표시한다. 반려는 의견 필수 대화상자로 받는다.
- 상태 배지는 기존 `StatusBadge`와 UI.md §3.2 톤을 따른다. 새 상태 표기 **[제안]**: `in-review` 검토 중(warning), `changes-requested` 수정 요청(danger), `accepted` 수락(success), `rejected` 반려(neutral), `approved`+병합 대기 "승인됨 · 병합 대기"(info), 승인 이후 변경 "마지막 변경 전에 승인됨"(warning).
- PR 하나에 문서가 여러 개면(앱 밖에서 만든 PR) 문서마다 탭이나 목록으로 보여주고 승인·반려 버튼은 숨긴다 **[제안]**: "문서 1개짜리 PR만 앱에서 승인할 수 있습니다".

### 6.3 검토 중 목록 `/repos/[owner]/[repo]/reviews`

- 열린 `pm:` PR 목록: 문서 ID·제목, 유형, 상태, 작성자, 마지막 갱신, 라벨. 기존 `DataGrid`를 쓴다. 기본 정렬은 오래된 것부터 **[제안]**(오래 기다린 것 먼저).

### 6.4 편집기 **[제안]**

- 마크다운 입력은 `<textarea>` + [작성 | 미리보기] 탭. 별도 리치 에디터는 쓰지 않는다(의존성 최소화, 접근성).
- 미리보기는 `react-markdown` + `remark-gfm`. raw HTML은 렌더하지 않는다(`rehype-raw` 금지) → XSS 방지. 링크는 기본 `urlTransform`으로 `javascript:` 등을 막는다. 같은 렌더러를 검토 화면 본문·의견 표시에도 쓴다.
- 서버로 보내는 본문 최대 길이 100KB **[제안]**. 저장 전 페이지 이탈 시 브라우저 기본 확인(`beforeunload`).

## 7. 테스트

- 단위(vitest): 권한 판단, front-matter 쓰기(모르는 키·주석·본문 보존), 채번(기본 브랜치 + 열린 PR, 재시도), body-hash, 열린 PR 병합 그래프, GitHub 구현의 오류 매핑(409/422 → `VcsConflictError`, 보호 거부 → `VcsProtectedError`). 기존 msw 패턴을 쓴다.
- E2E mock(`e2e/mock-github/server.ts`): 저장소별 메모리 상태(파일·브랜치·PR·Issue·라벨·리뷰)와 쓰기 엔드포인트를 추가한다. `mockControl("reset")`로 초기화한다. 시나리오 제어(다음 커밋 충돌, 보호 브랜치 병합 거부)를 `mockControl`로 켠다.
- **[제안]** 쓰기 시나리오용 저장소 `acme/write`를 INIT §4 구조(`docs/requirements/REQ-*.md`, `functional/`, `non-functional/`)로 새로 만든다. 기존 `acme/app` fixture는 읽기 테스트용으로 그대로 둔다.
- E2E 시나리오(2a): REQ 등록 → 대시보드에 검토 중 표시 / 대리 작성 / REQ 수락 → accepted / REQ 반려 / FR·NFR 2개 분리 → PR 2개 / FR 승인 → approved + verified / FR 반려 → changes-requested, PR 열림 / 충돌 → 다시 불러오기 안내 / 보호 브랜치 병합 거부 → 병합 대기 안내 / 권한 없는 사용자 → 버튼 비활성 + 이유. 2b: 저장소 생성, 골격 초기화 PR, 역할 편집 PR.
- 스크린샷은 새 화면만 추가로 찍고, 바뀐 기존 화면(사이드바)은 다시 찍는다.

## 8. 제약 (hand-off §3 요약)

- 호스팅 서비스 API는 서버에서만 호출. 화면·도메인 코드는 `@/lib/vcs`만 import(ESLint).
- 앱 DB·캐시 없음. 토큰은 서버 쿠키 세션에만.
- OKF: `type` 필수, 앱 필드 `x-pm-`, 계층은 폴더, 모르는 키 보존, 삭제 대신 `superseded_by`.
- Next 16 `cacheComponents: true`: 동적 데이터는 `<Suspense>` 안, Route Handler는 `connection()`.
- shadcn base-nova, Facade(`components/shared/ui`)만 import. 문구는 한국어. 상태 토큰 색.
- Git: 작성자 `benggri`, `Co-authored-by` 없음, 경로 명시 stage, push는 사용자 확인.

## 9. 검토한 접근 방식

| 결정 사항 | 검토한 안 | 선택 | 이유 |
|---|---|---|---|
| 계획 분할 | 한 계획 / 2a·2b | **2a·2b** [제안] | 2a만으로 요청→승인→분리 흐름이 완결된다. 저장소 생성·역할 편집은 독립적이다 |
| ID 채번 | A. 계산 + 경로 충돌 재시도 / B. 병합 시 확정 / A' = A + 열린 PR 포함 + 병합 직전 재확인 | **A'** [제안] | 검토 중 문서에도 ID가 필요하다. 열린 PR을 이미 읽으므로 추가 비용이 작다 |
| 보호 브랜치 병합 | 안내만 / GitHub 승인 리뷰 후 재시도 / 우회 | **리뷰 후 재시도, 그래도 막히면 안내** [제안] | 권한을 넘어서지 않으면서 "리뷰 1명 필수" 같은 흔한 규칙은 앱 안에서 통과한다 |
| REQ 반려 기록 | PR 닫기 / 반려 상태로 병합 | **반려 상태로 병합** [제안] | 문서가 기준(SSOT). 닫힌 PR에만 남은 결정은 `docs/`에서 사라진다 |
| 분리 결과 링크 | REQ에 FR 목록 기록 / FR→REQ 역계산 | **역계산** [제안] | 추가 PR·직접 커밋이 없고 그래프가 이미 계산한다 |
| FR/NFR Issue | 문서마다 Issue / REQ Issue 공유 | **REQ Issue 공유** [제안] | 대화가 한 곳에 모이고 Issue가 문서 수만큼 늘지 않는다 |
| 승인 이후 변경 감지 | 파일별 커밋 시각 비교 / 본문 해시 | **본문 해시** [제안] | API 호출 없이 순수 함수로 판단(NFR-2) |
| 쓰기 진입점 | Route Handler / Server Action | **Server Action** [제안] | 기본 Origin 검사(CSRF), JS 없는 폼 제출, 코드량이 적다 |
| 편집기 | 리치 에디터 / textarea + 미리보기 | **textarea + react-markdown** [제안] | INIT "마크다운 입력 + 미리보기" 그대로. raw HTML 미렌더로 XSS 차단 |
| 화면 구조 | 한 페이지 유지 / 사이드바 + 페이지 | **사이드바** [제안] | 페이지가 3개 이상. UI.md §5에서 예고 |
| 저장소 생성 기본값 | 공개 / 비공개 | **비공개, 템플릿 없음, 생성자 owner** [제안] | 요구사항 문서는 보통 비공개다. 템플릿은 저장소마다 달라 일반화하기 어렵다 |

## 10. 남은 질문

1. ~~CHARTS-GRID D1~~ **[사용자-수정 2026-12-17]** 칸반식 행 드래그를 원한다(카드를 상태 열 사이로 옮겨 상태 변경을 커밋). 드래그는 화면의 상태만 바꾸고(변경 대기 표시), **저장 버튼을 눌러야 커밋된다** — 여러 카드를 옮긴 뒤 한 번에 저장하며, 저장 전에는 취소할 수 있다 **[사용자-수정 2026-12-17]**. Plan 3 범위이며 Plan 2에는 영향이 없다. 상태 변경은 직접 커밋 대상이므로 2a의 `commitOrPropose`(브랜치 보호 시 PR 경유)와 충돌 처리를 그대로 쓴다.
2. 위 **[제안]** 항목 중 이의가 있는 것.

## 11. 구현자에게 남긴 사항 **[구현자]**

- `VcsClient` 쓰기 메서드의 정확한 시그니처와 GitHub 구현 API 선택(Git Data API vs `createCommitOnBranch`).
- 열린 PR 읽기 GraphQL 쿼리 모양과 캐시 키.
- OKF v0.3의 `verified`, `index.md` 필드 이름.
- Server Action 구성(파일 배치, `useActionState` 사용 방식, 재검증 방식).
- 검토 화면 의견 목록의 페이지네이션(기본 최근 100건이면 충분).
