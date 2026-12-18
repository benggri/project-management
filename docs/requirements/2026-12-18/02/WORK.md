# Project Management — 개발·테스트·배포 쓰기 요구사항 (Plan 3)

> 상태: v1 (2026-12-18) · 상위 문서: [INIT.md](../../2026-12-17/01/INIT.md) §2.1, §3, §4, §4.3, §5.4, §5.6, §5.7 · [WRITE.md](../../2026-12-17/04/WRITE.md) §2.1, §4, §10-1 · [CHARTS-GRID.md](../../2026-12-17/03/CHARTS-GRID.md) D1 · 인계: [hand-off-plan3.md](./hand-off-plan3.md)
> 표기: **[결정]** INIT·WRITE에서 이미 정한 사항 · **[사용자-수정 2026-12-18]** 이번 대화에서 사용자가 정하거나 확인한 사항 · **[제안]** 작성자가 정한 사항(이의 있으면 수정) · **[구현자]** 구현자가 정할 사항

## 1. 목적과 배경

- Plan 2까지 앱은 요구사항(REQ → FR/NFR → 승인)까지만 쓴다. INIT §3의 4~7단계(분해·할당, 개발, 테스트, 배포)를 앱 안에서 끝낼 수 있게 한다.
- 이 단계의 쓰기는 모두 **기본 브랜치 직접 커밋**이다(INIT §5.4). 브랜치가 보호되어 있으면 `pm:direct` PR을 거친다(WRITE §4.4).
- 결과는 대상 저장소의 `docs/` 문서로만 남는다. 앱에는 상태를 저장하지 않는다.

### 1.1 성공 기준

- manager가 승인된 FR 하나에서 Epic·Story·Task·OPS를 한 화면에서 만들면, 한 커밋으로 INIT §4 폴더 계층에 문서가 생기고 담당자가 지정된다.
- developer가 작업 보드에서 자기 Task를 `testing`까지 옮기고 [저장]하면 한 커밋으로 반영된다. `done` 열에는 놓을 수 없고 이유가 보인다.
- qa가 `testing` 카드를 `done`으로 옮겨 저장할 수 있다.
- 키보드만으로 카드 상태를 바꾸고 저장할 수 있다.
- 브랜치가 보호된 저장소에서도 같은 조작이 `pm:direct` PR로 반영되고, 이어지는 저장은 같은 PR에 쌓인다.
- 두 사람이 같은 카드를 동시에 옮기면 나중 사람의 저장은 덮어쓰지 않는다. 남은 대기 변경은 유지되고 무엇이 먼저 바뀌었는지 보인다.
- qa가 TEST를 만들고 실행 결과를 기록하면 본문 표에 행이 추가되고 상태가 `passed`/`failed`가 된다. 실패하면 그 자리에서 BUG를 만든다.
- owner·manager가 RELEASE를 만들고, 태그가 실제로 있을 때만 `released`로 바꿀 수 있다.
- 저장소에 들어가면 대시보드 맨 위에 내 역할에 맞는 "내 할 일"이 보인다.
- 문서 ID를 누르면 본문·front-matter·양방향 연결·Issue/PR·형식 경고를 한 화면에서 본다.

### 1.2 안티 목표

- 권한 밖의 상태 전이가 저장되는 것(화면에서만 막고 서버에서 통과하는 것 포함)
- 드래그만 하고 저장하지 않은 변경이 저장된 것처럼 보이는 것. 대기 변경은 항상 "저장 전"으로 구분해 표시한다.
- 동시 수정 시 남의 상태 변경을 조용히 덮어쓰는 것
- 앱이 모르는 front-matter 키나 본문(사람이 쓴 TEST 실행 이력 포함)을 잃어버리는 것
- 보호 브랜치 저장소에서 저장할 때마다 서로 충돌하는 `pm:direct` PR이 쌓이는 것
- Epic·Story 상태를 파일에 저장하는 것(INIT §4.3: 하위 Task에서 계산)
- 계층을 front-matter에 적는 것(INIT §4.1: 폴더로만)

## 2. 범위와 분할 **[사용자-수정 2026-12-18]**

| 계획 | 범위 |
|---|---|
| **3a** | 직접 커밋 기반 확장(§4), 문서 상세 **읽기 전용**(§5.1), 분해(Epic·Story·Task·OPS 생성 + 할당, §5.2), 작업 보드(칸반, 상태 전이, 담당자 변경, §5.3), 저장 충돌(§5.4) |
| **3b** | TEST 작성·실행 결과 기록(§5.5), BUG 등록(§5.6), RELEASE 작성·`released` 전환(§5.7), 내 할 일(§5.8), 문서 상세 편집과 Issue 댓글(§5.9) |

- 문서 상세를 3a로 앞당긴 이유: 3a에서 만든 문서를 확인할 곳이 필요하고, E2E가 생성 결과를 상세 화면에서 단언할 수 있다.
- 각 계획은 단독으로 동작하고 테스트할 수 있다. 3a가 끝나면 INIT §3의 4~5단계가 앱 안에서 완결된다.

### 2.1 제외

- 설치 토큰 대리 커밋, 쓰기 권한 없는 client·business-unit의 REQ 등록 — Plan 4
- 문서 삭제·이동(`superseded_by` 작성) UI — 미정
- 태그·GitHub Release 생성. 앱은 확인만 한다 **[사용자-수정 2026-12-18]**.
- 보드 카드 순서 저장(문서에 순서 필드가 없다. CHARTS-GRID §2와 같은 이유)

## 3. 역할과 권한

### 3.1 행위별 권한 (INIT §2.1)

| 행위 (`WriteAction` 제안 이름) | 역할 | GitHub 권한 | 계획 |
|---|---|---|---|
| 분해: Epic·Story·Task·OPS 생성 (`work.create`) | manager | write | 3a |
| 담당자 지정·변경 (`work.assign`) | manager | write | 3a |
| 상태 변경 (`work.status`) | §3.2 전이 표 | write | 3a |
| TEST 작성·상태 변경·결과 기록 (`test.write`) | qa, manager | write | 3b |
| BUG 등록 (`bug.create`) | qa, manager | write | 3b |
| RELEASE 작성·상태 변경 (`release.write`) | owner, manager | write | 3b |
| 작업 문서 제목·본문 수정 (`work.edit`) **[제안]** | Epic·Story·Task·OPS: manager / TEST·BUG: qa, manager / RELEASE: owner, manager | write | 3b |
| 병합된 문서의 Issue 댓글 (`review.comment` 재사용) | stakeholder 제외 전부 | read(실패 시 403 안내, WRITE §3) | 3b |

- **[결정]** 역할(`docs/members.md`)과 GitHub 권한을 모두 충족해야 한다. 부족하면 버튼은 보이되 비활성화하고 이유를 표시한다(WRITE §3). 서버(Server Action)에서 같은 함수로 다시 검사한다.
- **[결정]** members.md가 없으면 모든 Plan 3 쓰기를 막고 "역할 파일이 필요합니다(골격 초기화)"로 안내한다(기존 `can()` 규칙).

### 3.2 상태 전이 표 **[사용자-수정 2026-12-18]**

| 유형 | 담당 developer·manager | qa |
|---|---|---|
| Task | `todo`·`in-progress`·`review`·`testing` 사이 어느 방향이든 | `testing → done`, `testing → in-progress`, `done → in-progress`(다시 열기) |
| BUG | `open`·`in-progress`·`testing` 사이 어느 방향이든 | `testing → closed`, `testing → in-progress`, `closed → in-progress`(다시 열기) |
| OPS | `todo`·`in-progress`·`done` 사이 어느 방향이든 (QA 대상이 아니므로 담당자가 완료) | qa라는 이유로 생기는 권한은 없다(담당자이면 왼쪽 열과 같다) |

- **manager**는 담당자가 아니어도, 담당자가 없어도 "담당" 열의 전이를 할 수 있다.
- **developer**는 `x-pm-assignee`가 자기 login(대소문자 무시)인 Task·BUG만 바꿀 수 있다. OPS는 담당자이면 역할과 무관하게 바꿀 수 있다 **[제안]**(OPS 담당자는 developer가 아닐 수 있다. 다만 역할이 하나 이상 있어야 한다).
- developer는 담당자 없는 항목을 스스로 맡을 수 없다(할당은 manager).
- **Task·BUG**의 `done`·`closed`로 가거나 거기서 나오는 전이는 qa만 할 수 있다. manager라도 qa 역할이 없으면 못 한다. **OPS의 `done`은 이 규칙의 예외다**(담당자·manager가 완료한다).
- 역할이 여러 개면 가능한 전이의 합집합이다.
- 같은 상태로의 전이는 변경이 아니다.
- **[제안]** 상태가 없거나 알 수 없는 값인 카드(형식 경고 대상)는 "상태 없음" 열에 둔다. manager만 그 카드를 `done`·`closed`가 아닌 열로 옮길 수 있다(qa는 `done`·`closed`로 바로 옮길 수 없다. 먼저 정상 상태가 되어야 한다).
- 이 판단은 I/O 없는 순수 함수다(예: `lib/pm/transitions.ts`의 `canTransition({ type, from, to, assignee, viewer, roles })` → `Decision`). 보드의 "놓을 수 있는 열" 표시와 서버 검증이 같은 함수를 쓴다.
- 거부 이유 문구 **[제안]**: `완료(done) 전환은 qa만 할 수 있습니다`, `닫기(closed) 전환은 qa만 할 수 있습니다`, `다시 열기는 qa만 할 수 있습니다`, `담당자만 상태를 바꿀 수 있습니다`, `담당자가 없는 항목은 manager만 바꿀 수 있습니다`, `이 유형에 없는 상태입니다`.

## 4. 직접 커밋 기반 확장 (3a)

2a의 `commitOrPropose(FileChange[])`를 처음 화면에서 쓴다. 다음을 더한다.

### 4.1 열린 `pm:direct` PR에 이어서 커밋 **[사용자-수정 2026-12-18]**

- 열린 `pm:direct` PR이 있으면(`state.ops.direct`, 가장 오래된 것) 기본 브랜치를 시도하지 않고 **그 PR의 브랜치에 커밋**한다. 2b `pm:members`와 같은 규칙이다.
  - 이유: 보호 브랜치에서는 병합 전까지 기본 브랜치가 옛 상태다. 매번 새 PR을 만들면 같은 파일을 고치는 PR끼리 충돌한다.
- 열린 PR이 없으면 지금처럼 기본 브랜치에 커밋하고, `VcsProtectedError`면 새 `pm:direct` PR을 만든다.
- **기준 내용(blob SHA)은 커밋할 브랜치에서 읽는다.** 열린 `pm:direct` PR이 있으면 그 브랜치, 없으면 기본 브랜치다. 화면은 이미 열린 `pm:` PR의 변경을 그래프에 합쳐 읽으므로(WRITE §5.12) 사용자가 보는 상태와 기준이 같다.
- **대상 PR 판정** **[제안, builder check 반영]**: 한 문서가 "대상 `pm:direct` PR 안"인지는 그 PR의 `changedPaths`로 판단한다(그래프가 어느 PR 버전을 보여주는지와 무관). 대상이 아닌 다른 열린 `pm:` PR(더 새로운 `pm:direct` PR 포함)의 `changedPaths`에 있는 문서는 잠근다(아래 잠금 규칙). 동시에 두 사람이 보호 브랜치에 처음 저장해 `pm:direct` PR이 둘 생기는 경쟁은 감수한다(배너에 둘 다 보이고, 이후 저장은 가장 오래된 PR로 간다).
- **PR 파일 수 한도**: 열린 PR 파일 읽기 한도(`MAX_CR_FILES`, 지금 20)를 GraphQL 한 페이지 최대치인 **100**으로 올린다. 대상 `pm:direct` PR이 100개를 넘어(`filesTruncated`) 일부만 읽혔으면 쓰기를 거부한다: `PR #{id}의 변경 파일이 너무 많습니다. GitHub에서 병합한 뒤 다시 시도하세요`. 채번도 그 PR을 다 읽지 못하면 같은 이유로 거부한다(중복 ID 방지).
- 결과 메시지: 기본 브랜치 커밋 `저장소에 반영했습니다` / 새 PR `브랜치 보호로 PR 경유 중` + PR 링크 / 이어서 커밋 `브랜치 보호로 PR #{id}에 이어서 반영했습니다` + PR 링크 **[제안]**.
- 대상 파일이 다른 열린 `pm:` PR(`pm:request`·`pm:requirement`·`pm:members`·`pm:init`)에서 바뀌고 있으면 그 문서는 쓰기 대상에서 거부한다: `다른 변경 요청(PR #{id})에서 수정 중인 문서입니다` **[제안]**. 보드에서는 그 카드를 잠그고 같은 이유를 보여준다.

### 4.2 읽고-확인하고-쓰기

- 모든 Plan 3 쓰기 흐름은 서버에서 **화면이 본 것과 같은 버전을 다시 읽고**(`readFile`), 화면이 본 값(예: 옮기기 전 상태)과 같은지 확인한 뒤, `setFields`로 바꿔 커밋한다.
  - 화면이 보는 버전: 대상 `pm:direct` PR이 바꾸는 파일이면 그 PR 브랜치, 아니면 **기본 브랜치**다(PR 브랜치는 기본 브랜치보다 뒤처져 있을 수 있다) **[제안, builder check 반영]**.
  - 기본 브랜치에 직접 커밋할 때는 읽은 `blobSha`를 `baseBlobSha`로 쓴다.
  - 대상 PR 브랜치에 커밋하는데 그 PR이 바꾸지 않는 파일이면: 내용은 기본 브랜치 버전에 변경을 적용한 것이고, `baseBlobSha`는 PR 브랜치에서 그 파일의 현재 blob SHA(없으면 `null`)다. PR 브랜치를 기본 브랜치로 갱신(update-branch)하지는 않는다. 그사이 기본 브랜치에서 같은 줄이 바뀌면 GitHub PR 병합 충돌로 드러나고 사용자가 GitHub에서 해결한다(감수).
- 읽은 뒤 커밋 사이에 바뀌면 `VcsConflictError` → `CONFLICT_MESSAGE`(2a)와 [다시 불러오기].
- 새 문서는 `baseBlobSha: null`로 커밋한다. 경로가 이미 있으면 충돌로 보고 번호를 다시 계산해 최대 3번 재시도한다(WRITE §5.11과 같다).

### 4.3 문서 ID와 경로 **[제안]**

- 채번은 `nextDocId`를 유형 `EPIC`·`STORY`·`TASK`·`OPS`·`BUG`·`TEST`로 넓힌다. 다음 번호 = max(기본 브랜치 + 열린 `pm:` PR의 같은 유형 ID) + 1, 3자리 0 채움. Epic·Story의 ID는 폴더 이름에서 읽는다(`docIdFromPath`와 같은 규칙).
- 한 커밋에서 같은 유형을 여러 개 만들면 번호를 차례로 이어서 준다(TASK-004, TASK-005).
- 경로(INIT §4, slug는 2a `slugify` 그대로 — 한글 제목이면 slug 없이 ID만):
  - Epic: `docs/development/epic/EPIC-001-<slug>/epic.md`
  - Story: `<epic 폴더>/story/STORY-001-<slug>/story.md`
  - Task: `<story 폴더>/task/TASK-001-<slug>.md`
  - OPS: `<story 폴더>/ops-task/OPS-001-<slug>.md`
  - BUG: `<story 폴더>/bug/BUG-001-<slug>.md`
  - TEST: `docs/test/TEST-001-<slug>.md`
  - RELEASE: `docs/release/RELEASE-YYYY-MM-DD.md`(ID 규칙이 날짜형이다)
- 기존 Epic·Story가 INIT과 다른 폴더(예: `docs/epics/EPIC-001/`)에 있어도, 그 문서의 폴더 아래에 `story/`·`task/` 등을 만든다.

### 4.4 front-matter **[제안]**

- 새 문서는 2a `createDocument`로 만든다(키 순서: `type`, `title`, `x-pm-status`, 그 외 `x-pm-*`). 본문은 `# <제목>`과 사용자가 입력한 설명.
- Epic·Story: `type`, `title`, `x-pm-requirements`. **`x-pm-status` 없음.**
- Task: `type: task`, `title`, `x-pm-status: todo`, `x-pm-layer`(선택), `x-pm-assignee`(선택), `x-pm-requirements`.
- OPS: `type: ops-task`, `title`, `x-pm-status: todo`, `x-pm-assignee`(선택), `x-pm-requirements`.
- BUG: `type: bug`, `title`, `x-pm-status: open`, `x-pm-layer`(선택), `x-pm-assignee`(선택), `x-pm-tests`.
- TEST: `type: test`, `title`, `x-pm-status: draft`, `x-pm-requirements`.
- RELEASE: `type: release`, `title`, `x-pm-status: planned`, `x-pm-tag`, `x-pm-repo`(선택), `x-pm-requirements`, `x-pm-tasks`.
- 링크 값은 번들 루트 기준(`/requirements/functional/FR-001-….md`). 담당자를 비우면 키를 쓰지 않는다. 기존 문서에서 담당자를 비우면 `x-pm-assignee` 키를 지운다.
- 그래프 링크 필드(`LINK_FIELDS`)에 `epic`·`story`·`ops-task`의 `x-pm-requirements`, `task`·`bug`의 `x-pm-tests`, `release`의 `x-pm-tasks`를 추가한다(끊어진 링크 경고와 상세 화면 역링크에 쓰인다). 추적표 집계 규칙은 바꾸지 않는다.

### 4.5 커밋 메시지 **[제안]**

- 분해: `pm: EPIC-001 ▸ STORY-002 작업 3건 추가` 형식(새로 만든 것 위주로 요약). 본문에 만든 문서 목록.
- 보드 저장: `pm: 상태·담당자 변경 n건`, 본문에 `- TASK-001: in-progress → testing`, `- TASK-002: 담당 dave → erin`.
- TEST 결과: `pm: TEST-001 실행 결과 기록(실패)`. BUG: `pm: BUG-003 등록`. RELEASE: `pm: RELEASE-2026-12-18 작성` / `…released`.
- `pm:direct` PR 제목: 처음 PR을 만들 때의 커밋 메시지 첫 줄.

## 5. 기능

### 5.1 문서 상세 (3a 읽기 전용) **[사용자-수정 2026-12-18]**

- 경로: `/repos/[owner]/[repo]/docs/[...path]`. `path`는 `docs/` 뒤의 경로다(예: `/repos/acme/app/docs/development/epic/EPIC-001-auth/epic.md`). ID가 중복될 수 있어 ID 대신 경로를 쓴다.
- 기본 브랜치 + 열린 `pm:` PR을 합친 그래프(대시보드와 같은 데이터)에서 찾는다. 없으면 "문서를 찾을 수 없습니다"(404 화면).
- 구성(위에서 아래로):
  1. 계층 경로: `EPIC-001 인증 ▸ STORY-002 카카오 로그인` (각각 상세 링크)
  2. 제목, ID, 유형, 상태 배지(Epic·Story는 계산된 상태, "계산됨" 표시), 담당자·레이어, "변경 검토 중 PR #n ↗"(열린 PR에 있을 때)
  3. 본문(2a 마크다운 렌더러, raw HTML 금지)
  4. front-matter 표: 모든 키와 값(모르는 키 포함). 값이 객체·배열이면 YAML 그대로 고정폭으로 보여준다.
  5. 연결 문서 — "이 문서가 가리키는 문서"(필드별)와 "이 문서를 가리키는 문서"(역링크, 필드별). 계층(하위 Story·Task 목록)도 여기에 둔다. 끊어진 링크는 경고 색으로 표시한다.
  6. Issue·PR: `x-pm-issue`, `x-pm-change-request` 같은 외부 링크와, 이 문서를 바꾸는 열린 `pm:` PR.
  7. 형식 경고: 그래프 경고 중 이 문서 경로의 것
- 진입: 대시보드 추적표·작업 표·경고 패널, 작업 보드 카드, 분해 결과 링크의 문서 ID. 기존 "검토 중" 행이 검토 화면으로 가는 링크는 그대로 둔다(검토 화면이 우선).
- 3a에서는 버튼이 없다. FR/NFR 상세에는 [분해](§5.2)만 둔다.

### 5.2 분해: Epic·Story·Task·OPS 생성 + 할당 (3a) **[사용자-수정 2026-12-18]**

- 경로: `/repos/[owner]/[repo]/requirements/[id]/breakdown`(2a `split`과 같은 `[id]` 방식. catch-all 뒤에는 세그먼트를 둘 수 없다). 시작 FR/NFR은 승인(`approved`)되어 있고 기본 브랜치에 병합된 것이어야 한다. 아니면 비활성 + `승인된 요구사항에서만 분해할 수 있습니다`.
- 진입: 승인된 FR/NFR 상세(§5.1)와 대시보드 추적표 행의 [분해]. manager가 아니면 비활성 + 이유.

```
분해: FR-001 소셜 로그인                              연결 요구사항 [FR-001 ✕] [+ 요구사항 추가 ▾]
Epic   (●) 기존 [EPIC-001 인증 ▾]   ( ) 새로 [제목        ]
Story  ( ) 기존 [            ▾]   (●) 새로 [카카오 로그인  ]
작업 ┌ 유형 ─┬ 제목 ──────────┬ 레이어 ┬ 담당자 ─────────┐
     │ Task │ 로그인 버튼     │ FE ▾  │ dave ▾ (FE만)   │ [✕]
     │ OPS  │ 카카오 앱 등록   │  —    │ bob ▾           │ [✕]
     └ [+ 작업 추가] ────────────────────────────────────┘
                                                      [만들기]
```

- **한 화면, 한 커밋.** Epic과 Story는 각각 "기존 선택" 또는 "새로 만들기". 새 Story는 Epic(기존 또는 새)이 있어야 하고, 작업 행은 Story(기존 또는 새)가 있어야 한다.
- 작업 행은 0개 이상, 최대 20개 **[제안]**(2a `MAX_SPLIT_ITEMS`와 같다). 새로 만드는 문서가 하나도 없으면 `만들 문서가 없습니다`.
- 기존 Story를 고르면 Epic 선택은 그 Story의 상위 Epic으로 고정된다.
- 연결 요구사항: 시작 FR/NFR이 기본값이다(지울 수 없다 **[제안]**). 승인된 다른 FR/NFR을 더 붙일 수 있다. 새 Epic·Story·Task·OPS의 `x-pm-requirements`에 모두 같은 목록을 적는다. 기존 Epic·Story는 고치지 않는다 **[제안]**(링크가 필요하면 3b 상세 편집에서).
- 제목 1~100자(2a `validateTitleBody`). 작업 행에 설명(본문)은 받지 않는다 **[제안]**. 본문은 `# 제목`만 만들고, 자세한 내용은 3b 상세 편집에서 쓴다. Epic·Story도 같다.
- **담당자 후보** **[결정 INIT §2]**: 역할 파일(members.md)에 있고 collaborators에 있는(`active`) 사람.
  - Task: 역할에 developer가 있는 사람. 레이어를 고르면 그 레이어가 `layers`에 있는 사람만(레이어가 없는 developer는 "레이어 미지정"으로 모든 레이어 후보에 포함 **[제안]**).
  - OPS: 역할이 하나 이상 있는 모든 사람(stakeholder만 가진 사람 제외 **[제안]**).
  - collaborators를 읽을 수 없으면(403) members.md만으로 후보를 만든다.
  - 서버는 보낸 담당자가 후보 규칙에 맞는지 다시 확인한다. 아니면 `잘못된 요청입니다`.
- 레이어 값: 고정 목록 `frontend`·`bff`·`backend`·`db`·`infra`(2b `LAYERS`). 화면 표기는 FE·BFF·BE·DB·Infra **[제안]**. OPS는 레이어가 없다.
- 성공하면 결과 화면(`WriteResultView`)에 만든 문서마다 상세 링크(앱 내부)를, `pm:direct`를 거쳤으면 PR 링크를 보여준다.
- 실패해도 입력이 남는다(제어 폼).

### 5.3 작업 보드 (3a) **[사용자-수정 2026-12-18]**

- 경로: `/repos/[owner]/[repo]/board`. 사이드바에 "작업 보드"를 추가한다(대시보드 다음). 대시보드 `#work` 표는 읽기용으로 그대로 둔다.

```
작업 보드   유형 [Task ▾]  Story [전체 ▾]  레이어 [전체 ▾]  담당자 [나 ▾]     변경 대기 3건 [취소] [저장]
┌ 할 일 ─────┐┌ 진행 중 ───┐┌ 리뷰 ──────┐┌ 테스트 ────┐┌ 완료 ──────┐
│ TASK-003 ● ││ TASK-001   ││            ││ TASK-002   ││ 🔒 (qa만)   │
│ BE · dave  ││ FE · dave  ││            ││ BE · dave  ││            │
└────────────┘└────────────┘└────────────┘└────────────┘└────────────┘
 ● = 저장 전 변경 대기
```

- **유형별 보드**: Task(기본)·BUG·OPS 중 하나를 고른다. 열은 그 유형의 상태(INIT §4.3) 순서다. 상태가 없거나 모르는 값인 카드가 있으면 맨 앞에 "상태 없음" 열을 더한다. Epic·Story는 카드가 아니고 필터로만 쓴다.
- **필터**: Story(그 Story 폴더 아래 카드만. Epic ▸ Story 이름으로 표시), 레이어(Task·BUG), 담당자(사람, "담당자 없음", "전체"). 담당자 기본값은 역할에 developer가 있으면 "나", 아니면 "전체". 필터는 URL 검색 매개변수에 남긴다 **[제안]**(새로고침·공유).
- **카드**: ID(상세 링크), 제목, 레이어, 담당자, "변경 검토 중"(열린 `pm:direct` PR에 있을 때) 또는 잠금(다른 `pm:` PR, §4.1). 대기 변경이 있으면 "저장 전" 표시와 원래 상태(`진행 중 → 테스트`)를 보여준다.
- **드래그**: 카드를 다른 열에 놓으면 화면 상태만 바뀌고 대기 목록에 들어간다. 드래그하는 동안 놓을 수 없는 열은 흐리게 하고 열 머리에 이유를 보여준다(§3.2 `canTransition`). 놓을 수 없는 열에 놓으면 아무 일도 없다.
- **키보드 대안**: 카드에 초점을 두고 `←`/`→`로 이웃한 허용 열로 옮긴다(허용되지 않으면 그대로 두고 이유를 알림 영역에 읽어 준다). 카드 메뉴 [⋯]에 "상태 바꾸기"(허용 상태만 활성, 나머지는 비활성 + 이유)와 "담당자 바꾸기"(manager)를 둔다. 이동 결과는 `aria-live` 영역으로 알린다("TASK-001을 테스트로 옮겼습니다. 저장 전입니다.").
- **담당자 바꾸기**(manager): 후보 규칙은 §5.2와 같다(카드 유형·레이어 기준). "담당자 없음"도 고를 수 있다. 상태 변경과 같이 대기 목록에 들어간다.
- **대기 목록**: 카드마다 원래 값과 새 값을 기억한다. 같은 카드를 원래 값으로 되돌리면 대기에서 빠진다. 헤더에 `변경 대기 n건`, [취소](모두 버림, 확인 없음 **[제안]**), [저장]. 대기 변경이 있을 때 페이지를 떠나면 브라우저 기본 확인(`beforeunload`). 유형을 바꿔도 대기 변경은 유지되고 개수는 전체를 센다 **[제안]**.
- **저장**: 대기 변경 전체를 한 번의 Server Action으로 보낸다. 서버는 카드마다 §3.2·§5.2 규칙을 다시 확인하고, §4.2 읽고-확인하고-쓰기로 **한 커밋**에 담는다. 권한 밖 항목이 하나라도 있으면 아무것도 쓰지 않고 그 항목과 이유를 보여준다. 진행 중에는 [저장]·[취소]·드래그를 막고 `aria-busy`.
- 저장 성공 후 보드는 GitHub에서 다시 읽은 데이터로 그려진다(낙관적 UI 아님). 결과 메시지는 보드 위 `role=status` 영역에 보여준다(보드를 벗어나지 않는다).
- 권한이 아예 없는 사용자(read 권한, 역할 없음 등)는 보드를 읽기 전용으로 본다. [저장]·드래그 대신 이유를 한 줄로 보여준다.
- **[구현자]** 드래그 라이브러리. 기존 열 순서 드래그에 쓴 라이브러리가 있으면 그것을 쓴다. 열 사이 이동만 필요하고 열 안 순서는 저장하지 않는다.

### 5.4 저장 중 충돌 (3a) **[제안, 사용자 확인 2026-12-18]**

- 서버가 카드의 현재 값(커밋할 브랜치에서 읽은 값)이 화면이 본 원래 값과 다르면 그 카드는 "다른 사람이 먼저 바꿈"이다. 이때는 **아무것도 커밋하지 않고** 카드별 결과를 돌려준다.
- 화면은 최신 데이터로 다시 그린 뒤:
  - 서버 값이 원래 값과 같은 카드: 대기 변경을 그대로 다시 적용해 둔다.
  - 다른 사람이 먼저 바꾼 카드: 대기에서 빼고 `다른 사람이 먼저 바꿨습니다: TASK-002 리뷰 → 테스트` 형식으로 알린다(여러 건이면 목록).
  - 자동으로 다시 커밋하지 않는다. 사용자가 확인하고 [저장]을 다시 누른다.
- 읽은 뒤 커밋 사이의 경쟁(`VcsConflictError`)도 같은 방식으로 처리한다. 이때는 카드별 원인을 모르므로 전체를 다시 읽고 위 규칙을 적용한다.
- 카드가 사라졌거나(삭제·이동) 잠겼으면 대기에서 빼고 이유를 알린다.

### 5.5 TEST 작성·실행 결과 기록 (3b) **[제안]**

- **작성**: `/repos/[owner]/[repo]/tests/new?requirement=<경로>`. 진입은 FR/NFR 상세의 [TEST 작성](qa·manager). 입력: 제목, 연결 요구사항(시작 FR/NFR 기본 + 추가, 승인 여부 무관 — 테스트는 검토 중에도 준비할 수 있다), 본문(2a 편집기: 절차·기대 결과). 상태 `draft`.
- 본문 끝에 빈 실행 이력 표를 함께 만든다:

```
## 실행 이력

| 일시 | 실행자 | 결과 | 메모 |
|---|---|---|---|
```

- **상태 변경** `draft ↔ ready`: TEST 상세에서(qa·manager). `passed`·`failed`에서는 결과를 다시 기록하는 것이 재실행이다(상태를 `ready`로 되돌리지 않는다).
- **결과 기록**: TEST 상세의 [결과 기록](qa·manager). 상태가 `ready`·`passed`·`failed`일 때만(`draft`면 비활성 + `준비(ready) 상태로 바꾼 뒤 기록하세요`). 입력: 결과(통과/실패, 필수), 메모(선택, 500자 이하, 줄바꿈은 공백으로, `|`는 `\|`로 이스케이프). 실행자 = 로그인 사용자, 일시 = KST(`kstIso`, 분 단위 표기 `2026-12-18 11:00`).
  - 한 커밋에 표 행 추가 + `x-pm-status`를 `passed`/`failed`로.
  - 표 찾기: 본문에서 `## 실행 이력` 제목(레벨 2, 앞뒤 공백 무시)을 찾고, 그 아래 첫 마크다운 표의 마지막 행 뒤에 추가한다. 제목이 없으면 본문 끝에 제목과 표 머리를 새로 만든다. 제목은 있는데 바로 아래(빈 줄 무시) 표가 없거나 머리 열이 4개가 아니면 **거부**: `실행 이력 표를 읽을 수 없습니다. 문서의 "## 실행 이력" 표를 확인하세요` (2b `FrontMatterError`와 같은 태도). 표의 다른 행·다른 본문은 바이트 그대로 둔다.
  - 행 순서는 오래된 것 → 최신(아래에 추가) **[제안]**.
- 실패로 기록하면 결과 화면에 [BUG 만들기](§5.6)를 바로 보여준다.
- TEST 상세는 실행 이력 표를 본문 렌더링으로 보여준다(별도 파싱 화면 없음).

### 5.6 BUG 등록 (3b) **[제안]**

- 경로: `/repos/[owner]/[repo]/bugs/new?test=<TEST 경로>`. 진입은 TEST 상세 [BUG 만들기]와 실패 기록 결과 화면(qa·manager). TEST 없이 만들 수도 있다(쿼리 없음, 대시보드에서는 진입점 없음 — 상세 화면 링크만).
- 입력: 제목, Story(필수, 선택 상자), 레이어(선택), 담당자(선택, §5.2 Task 후보 규칙), 본문(2a 편집기). TEST에서 왔으면 본문 기본값에 TEST ID와 마지막 실행 메모를 넣는다.
- Story 후보: 모든 Story. 기본 선택은 TEST의 `x-pm-requirements`와 겹치는 `x-pm-requirements`를 가진 Task가 있는 Story 중 첫 번째(ID 순). 없으면 비워 둔다.
- 저장: `<story 폴더>/bug/BUG-n-<slug>.md`, `x-pm-tests: [/test/TEST-….md]`(번들 루트 기준, TEST에서 왔을 때). 상태 `open`. 한 커밋.

### 5.7 RELEASE 작성·`released` 전환 (3b) **[사용자-수정 2026-12-18]**

- 경로: `/repos/[owner]/[repo]/releases/new`. 사이드바 "새 RELEASE"(owner·manager, 아니면 비활성 + 이유).
- 입력: 날짜(기본 오늘 KST, 파일 이름이 된다), 제목, 태그(`x-pm-tag`, 필수, git ref 이름 규칙 검사), 저장소(`x-pm-repo`, 선택, `owner/name`), 포함 FR/NFR(승인된 것 중 다중 선택), 포함 Task(선택한 FR/NFR에 연결된 Task를 기본으로 체크, 그 외도 고를 수 있음), 본문(편집기).
- 같은 날짜 RELEASE 파일이 이미 있으면 `같은 날짜의 RELEASE가 이미 있습니다`(ID가 날짜라 번호를 늘릴 수 없다).
- 상태 `planned`로 만든다. **`released` 전환**은 RELEASE 상세에서(owner·manager). 태그가 실제로 있을 때만 활성화한다(`tagExists`, `x-pm-repo` 고려). 없으면 비활성 + `태그 {tag}가 {repo}에 없습니다. 태그를 만든 뒤 다시 시도하세요`. 서버에서 태그를 다시 확인한다. `released → planned`도 허용한다 **[제안]**(잘못 누른 경우).
- 태그 생성은 범위 밖이다.

### 5.8 내 할 일 (3b) **[사용자-수정 2026-12-18]**

- 저장소 진입 화면은 지금처럼 대시보드다. 대시보드 맨 위(경고 배너 다음, 차트 위)에 "내 할 일" 섹션을 둔다. 섹션 내비에도 추가한다.
- 역할마다 목록 하나. 순서는 developer → qa → owner → client·business-unit. 해당 역할이 없으면 그 목록은 없다. 어느 역할도 해당하지 않으면(manager만, stakeholder 등) 섹션을 숨긴다 **[제안]**.
  - developer "내 할당": `x-pm-assignee`가 나인 Task·BUG·OPS 중 `done`·`closed`가 아닌 것. 상태순.
  - qa "테스트 대기": `testing` 상태 Task·BUG, `ready` 상태 TEST(아직 결과 없음). ID순.
  - owner "승인 대기": 앱이 결정하는 열린 변경 요청(`pm:request`·`pm:requirement`, 검토 중 목록과 같은 집합). 오래된 것부터.
  - client·business-unit "내 REQ 진행": `x-pm-author`가 나인 REQ(대리 작성한 REQ는 `x-pm-requested-by`가 자유 텍스트라 요청자 목록에 나오지 않는다 — 감수 **[제안]**)와 그 진행(추적표의 같은 행 요약: 상태, FR/NFR 수, Task 완료/전체, TEST 통과/전체, 배포). 검토 중인 내 REQ(열린 PR 작성자가 나)도 포함.
- 각 목록은 최대 10개를 보여주고 "n건 더 보기"는 해당 화면(작업 보드 필터, 검토 중 목록)으로 연결한다 **[제안]**. 비어 있으면 `할 일이 없습니다`.
- 항목은 상세(§5.1) 또는 검토 화면으로 연결한다.

### 5.9 문서 상세 편집과 Issue 댓글 (3b) **[제안]**

- 상세 화면(§5.1)에 권한에 맞는 편집을 더한다. 모두 직접 커밋(§4)이다.
  - **상태**: Task·BUG·OPS는 §3.2 표대로 선택 상자(허용 상태만 활성). TEST는 `draft ↔ ready`, RELEASE는 §5.7. 저장은 한 파일, 보드와 같은 서버 검증.
  - **담당자·레이어**(manager, Task·BUG·OPS): §5.2 후보 규칙.
  - **제목·본문 수정**(§3.1 `work.edit`): 2a 편집기(`doc-edit-form`)를 재사용한다. 기준 blob SHA 충돌 처리는 2a와 같다. 모르는 키 보존.
  - **연결 요구사항 수정**은 하지 않는다(범위 밖, 필요하면 GitHub에서).
  - TEST: [결과 기록], [BUG 만들기]. FR/NFR: [분해], [TEST 작성]. RELEASE: [released로 바꾸기].
- **Issue 댓글**: `x-pm-issue`가 있는 문서(REQ·FR·NFR)이고 열린 `pm:` PR이 없을 때(병합된 문서) 상세 화면 아래에 Issue 댓글 목록(최근 100건)과 입력란을 둔다. 2a 검토 화면의 의견 UI와 같은 컴포넌트·권한(`review.comment`)을 쓴다. Issue 댓글 목록을 읽는 `VcsClient` 메서드(예: `listConversationComments(repo, id)`, GitHub `GET /issues/{n}/comments`)를 새로 추가한다. 열린 PR이 있으면 "검토 화면에서 의견을 남기세요"와 검토 화면 링크만 둔다(INIT §5.5: 검토 중 문서는 PR 리뷰 댓글).

## 6. 화면

- 사이드바: 대시보드, **작업 보드**(3a), 검토 중(n), 새 요청, **새 RELEASE**(3b), ─, 저장소 목록.
- 새 페이지는 모두 저장소 레이아웃(사이드바) 안이다. 동적 데이터는 `<Suspense>` 안.
- 상태 배지 색: 기존 `status-labels.ts`를 따른다. 없는 상태(`ready`·`planned`·`released`·`open`·`closed` 등)가 있으면 UI.md §3.2 톤으로 추가한다 **[구현자]**.
- 모든 버튼·셀·카드에 한국어 접근성 이름을 준다(예: 카드 `TASK-001 로그인 버튼, 진행 중, 담당 dave`, 카드 메뉴 `TASK-001 메뉴`).

## 7. 테스트

- **단위(vitest)**: `canTransition` 전 조합(유형 × 역할 × 담당 여부 × from·to), `can()` 새 행위, 채번 확장(Epic·Story 폴더 ID, 같은 커밋 연속 번호), 경로 생성, 분해 파일 목록 계산(기존/새 Epic·Story 조합, 링크 값), 담당자 후보 계산(레이어·미지정·403), 보드 저장 계획(대기 변경 → 파일 변경, 다른 사람이 먼저 바꿈 판정), 실행 이력 표 추가(제목 없음/있음/깨짐, 다른 바이트 보존, 이스케이프), 내 할 일 목록 계산, 역링크 계산, `commitOrPropose` 확장(열린 `pm:direct` 이어서 커밋, 보호 → 새 PR, 다른 PR 잠금). 가짜 `VcsClient`(`tests/lib/write/fake-vcs.ts`).
- **E2E mock 확장**:
  - qa 사용자 `frank`(collaborator write, members.md에 `qa`)를 추가한다.
  - **새 저장소 `acme/work`** 에 INIT §4 구조의 Epic·Story·Task·OPS·BUG·TEST·RELEASE를 준비한다(기존 E2E 수치 보존). 이 저장소에서는 dave(developer)와 frank(qa)가 **write** collaborator다(`acme/write`의 dave는 read라 보드 저장을 할 수 없다). 읽기 전용 시나리오에는 erin(read)을 쓴다.
  - `mockControl("protect-branch", { repo })`: 기본 브랜치 ref 갱신을 보호 오류로 거부한다(GitHub 응답 형태는 구현이 `VcsProtectedError`로 매핑하는 것과 맞춘다).
  - `mockControl("seed-tag", { repo, tag })`: 태그를 만든다(RELEASE `released` E2E).
  - 다른 사용자의 커밋을 흉내 내는 컨트롤(예: `mockControl("set-field", { repo, path, field, value })`) — 저장 중 "다른 사람이 먼저 바꿈" E2E.
- **E2E 시나리오** (스크린샷은 `docs/e2e-test/46`부터):
  - 3a: 문서 상세(Task, FR — 역링크·front-matter·경고) / bob(manager) 분해: 새 Epic+Story+Task 2+OPS 1, 담당자 레이어 필터 → 상세에서 확인 / dave(developer) 보드: 자기 Task를 `testing`까지 드래그·저장, `done` 열 놓을 수 없음 + 이유 / 남의 Task 드래그 불가 / 키보드로 이동·저장 / [취소] / frank(qa) `testing → done` / bob 담당자 바꾸기 / 보호 브랜치: 저장 → `pm:direct` PR + 배너, 다시 저장 → 같은 PR에 커밋(새 PR 없음) / 저장 중 다른 사람이 먼저 바꿈 → 해당 카드만 빠지고 나머지 유지 / read 권한·역할 없음 → 읽기 전용
  - 3b: TEST 작성 → ready → 실패 기록 → BUG 만들기 → Story `bug/`에 생김 / 통과 기록 → passed / 깨진 실행 이력 표 → 거부 / RELEASE 작성 → 태그 없음 → released 비활성 → 태그 시드 → released / 역할별 내 할 일(dave, frank, alice, carol) / 상세에서 상태·담당자·본문 수정 / 병합된 FR 상세에서 Issue 댓글
- 기존 E2E는 문구가 바뀐 단언만 갱신하고 지우지 않는다. 바뀐 기존 화면(사이드바, 대시보드 상단)은 다시 찍는다.

## 8. 제약 (hand-off §3 요약)

- 호스팅 서비스 API는 서버에서만. 화면·도메인 코드는 `@/lib/vcs`만 import. `lib/pm`은 `lib/write`를 import하지 않는다.
- 앱 DB·캐시 없음. 토큰은 서버 쿠키 세션에만. 클라이언트가 보낸 값(상태·담당자·레이어·경로)은 서버에서 다시 검증한다.
- OKF: `type` 필수, 앱 필드 `x-pm-`, 계층은 폴더, 모르는 키·본문 보존.
- Next 16 `cacheComponents: true`: 동적 데이터는 `<Suspense>` 안. Server Action `(_prev, form)`, owner/repo hidden input, 쓰기 후 `revalidatePath("/repos/[owner]/[repo]", "layout")`. 실패해도 입력이 남는 폼은 제어 상태.
- shadcn base-nova, Facade만 import, 한국어 문구, 상태 토큰 색, `aria-busy`, 낙관적 UI 없음(보드 대기 변경은 "저장 전"으로 구분 표시).
- Git: 작성자 benggri, `Co-authored-by` 없음, 경로 명시 stage, `.env.local` 읽기 금지, push는 사용자 확인. 기존 파일을 다시 포맷하지 않는다.

## 9. 검토한 접근 방식

| 결정 사항 | 검토한 안 | 선택 | 이유 |
|---|---|---|---|
| 계획 분할 | A. 3a 생성·전이·칸반 / 3b 나머지 / B. A + 읽기 전용 상세를 3a로 / C. 세 개로 | **B** [사용자-수정 2026-12-18] | 3a에서 만든 문서를 확인할 곳이 생기고 E2E가 상세에서 단언한다. C는 인계·리뷰 왕복이 늘어난다 |
| 보호 브랜치 반복 저장 | 매번 새 `pm:direct` PR / 열린 PR에 이어서 커밋 | **이어서 커밋** [사용자-수정 2026-12-18] | PR끼리 충돌하지 않는다. 2b `pm:members`와 같은 규칙 |
| 상태 전이 | INIT 최소 해석 / 역행 허용 + manager 전체 + qa 다시 열기 | **§3.2 표** [사용자-수정 2026-12-18] | 리뷰 반려·테스트 실패로 되돌아가는 흐름이 흔하다. 할당자인 manager가 막히면 안 된다 |
| 칸반 배치 | 한 보드에 전 유형 / 유형별 보드 / 대시보드 탭 | **유형별 보드, 별도 페이지** [사용자-수정 2026-12-18] | 상태 집합이 달라 섞으면 놓을 수 없는 열이 생긴다. 대시보드가 무거워지지 않는다 |
| 저장 충돌 | 대기 변경 버림 / 유지하고 재적용, 먼저 바뀐 카드만 뺌 | **유지·재적용** [사용자 확인 2026-12-18] | 여러 카드를 옮긴 작업을 한 카드 충돌로 잃지 않는다. 자동 재커밋은 하지 않아 사용자가 확인한다 |
| 생성 UI | 하나씩 / 한 화면 한 커밋 | **한 화면 한 커밋** [사용자-수정 2026-12-18] | 2a 분리 화면과 같은 경험. 계층이 한 번에 생긴다 |
| 역할별 첫 화면 | 역할별 다른 페이지로 이동 / 대시보드 위 "내 할 일" | **내 할 일 섹션** [사용자-수정 2026-12-18] | 역할이 여러 개인 사람의 기본 화면을 정할 수 없고, 대시보드로 한 번 더 이동해야 한다 |
| TEST 실행 이력 | front-matter 배열 / 본문 표 | **본문 표** [결정 INIT §4.3] | 표를 못 읽으면 거부(덮어쓰지 않음) |
| RELEASE released | 자유 전환 / 태그 존재 필요 | **태그 존재 필요** [사용자-수정 2026-12-18] | 배포 기록이 실제 태그와 어긋나지 않는다 |
| 상세 화면 주소 | ID / 경로 | **경로** [제안] | ID 중복이 경고로만 남는 저장소에서도 문서를 하나로 가리킨다 |

## 10. 구현자에게 남긴 사항 **[구현자]**

- 드래그 라이브러리와 보드 컴포넌트 구조. 키보드 대안과 `aria-live` 알림은 필수.
- 보드 저장 Server Action의 입력 형식(대기 변경 직렬화)과 카드별 결과 형식.
- mock의 보호 거부 응답 형태와 GitHub 구현의 `VcsProtectedError` 매핑 확인.
- 새 상태의 배지 색.
