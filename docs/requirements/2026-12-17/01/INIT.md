# Project Management — 요구사항

> 상태: 초안 v2 (2026-12-17) · 원본 초안을 브레인스토밍 결과로 확장함
> 표기: **[결정]** 요청자가 정한 사항 · **[제안]** 작성자가 정한 사항(이의 있으면 수정) · **[구현자]** 구현자가 정할 사항 **[사용자-수정]** 사용자가 수정한 사항

## 1. 목적

- 요구사항부터 테스트·배포까지 프로젝트 전 과정을 **GitHub 저장소의 `docs/` 폴더만으로** 관리하는 웹 애플리케이션을 만든다.
- 프로젝트 이해관계자가 **현재 진행 상태를 확인하고 요청을 남기기 위해** 연다.
- 각 역할(관리자·중간 관리자·개발자·QA)이 자기 단계의 작업(작성·분리·승인·분해·할당·개발·테스트)을 웹에서 수행하고, 결과는 저장소에 커밋된다.
- 향후 **제품화**(여러 조직·저장소에서 사용)를 전제로 설계한다.

### 1.1 성공 기준

- 요구사항 한 건이 **요청 → 승인 → 작업 분해 → 개발 → 테스트 → 배포**의 어느 단계에 있는지 대시보드 한 화면에서 보인다.
- 모든 상태는 저장소의 문서가 기준(Single Source of Truth)이다. 앱을 지워도 정보는 저장소에 남는다.
- 사람과 AI 에이전트가 같은 문서를 읽고 쓸 수 있다(OKF 준수).

### 1.2 안티 목표 (동작해도 실패로 보는 것)

- 앱 전용 DB나 캐시에만 존재하는 상태가 생기는 것
- 앱 밖에서(git, 에디터, AI 에이전트) 문서를 수정하면 앱이 깨지는 것
- 사용자에게 필요 이상의 GitHub 권한(전체 저장소 접근 등)을 요구하는 것

## 2. 사용자와 역할

| 역할 | 코드 | 예시 직책 | 주요 행위 |
|---|---|---|---|
| 이해관계자 | `stakeholder` | - | 역할 등록 필요 [사용자-수정] |
| 고객 | `client` | Client | 요구사항 추가·수정 [사용자-수정] |
| 현업 | `business-unit` | Business Unit | 요구사항 추가·수정 [사용자-수정] |
| 관리자 | `owner` | PO, PM | 요구사항 추가·수정, FR/NFR 승인·반려·의견, 역할 관리 |
| 중간 관리자 | `manager` | PM, PL, TA | 요구사항 → FR/NFR 분리, 승인된 FR로 Epic·Story·Task 생성, 할당 |
| 개발자 | `developer` | Frontend, BFF, Backend | 할당 항목 확인·개발, 상태 변경(`testing`까지) |
| QA | `qa` | 테스터 | TEST 작성·실행·결과 기록, BUG 등록, Task를 `done`으로 전환 |

- **[결정]** 역할은 **저장소 안의 역할 파일**(`docs/members.md`)로 정한다. 직책이 아니라 프로젝트별로 지정하며, 한 사람이 여러 역할을 가질 수 있다.
- **[결정]** GitHub repo collaborators 목록을 조회하고, 현재 사용자가 저장소에 추가되어 있는지 확인한다.
- **[결정]** 모든 사용자는 GitHub 계정이 있어야 하고 저장소 collaborator여야 한다. GitHub 계정이 없는 요청자의 REQ는 **관리자(PO) 또는 중간 관리자(Manager)가 대리로 작성**하고, 실제 요청자를 `x-pm-requested-by`(이름·소속 등 자유 텍스트)에 적는다.
- **[사용자-수정]** 역할 파일과 collaborators 대조 규칙:
  - collaborators에 없음 → 접근 불가(역할 파일에 있어도 "접근 권한 없음"으로 표시)
  - collaborators에 있으나 역할 파일에 없음 → `역할 지정 필요 사용자로 표시`
- **[사용자-수정]** 개발자의 세부 레이어(fe/bff/be)는 역할 파일에 `layers`로 기록하고, 할당 시 필터로 쓴다.

### 2.1 권한 매트릭스 **[사용자-수정]**

> REQ = 요구사항(원본), FR = 기능 요구사항, NFR = 비기능 요구사항. 모두 별도 문서다. **[결정]**

| 행위 | stakeholder | client | business-unit | owner | manager | developer | qa |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| 대시보드·문서 조회 | | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| REQ 등록 요청·댓글 | | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| REQ 대리 작성 (GitHub 계정 없는 요청자) | | | | ✅ | ✅ | | |
| REQ 작성·수정 | | ✅ | ✅ | ✅ | ✅ | | |
| FR/NFR 분리 | | | | | ✅ | | |
| FR/NFR 승인·반려 | | | | ✅ | | | |
| Epic·Story·Task·OPS 생성, 할당 | | | | | ✅ | | |
| 할당된 항목 상태 변경 (`testing`까지) | | | | | ✅ | ✅ | |
| TEST 작성·결과 기록, BUG 등록 | | | | | ✅ | | ✅ |
| Task·BUG를 `done`/`closed`로 전환 | | | | | | | ✅ |
| RELEASE 작성 | | | | ✅ | ✅ | | |
| 역할 파일 수정 | | | | ✅ | ✅ | | |

- **[결정]** 앱은 **GitHub 권한을 넘어서지 않는다.** 예외는 쓰기 권한 없는 사용자의 REQ 등록 하나뿐이다. 역할은 있는데 GitHub 권한이 부족하면(예: owner인데 read 권한) 그 기능을 비활성화하고 이유를 표시한다.
- 권한은 앱에서 강제한다. git으로 직접 커밋하면 우회할 수 있다는 점은 감수한다(PR 리뷰·브랜치 보호로 보완).

## 3. 업무 흐름

```
요구사항(REQ) ─▶ FR / NFR 분리 ─▶ 승인 ─▶ Epic ▸ Story ▸ Task/OPS ─▶ 개발 ─▶ 테스트(TEST) ─▶ 배포(RELEASE)
   │ PR + Issue      │ PR           │ PR 병합   │ 직접 커밋         │ 직접 커밋  │ 실패 시 BUG     │ 태그 확인
```

1. **요구사항(REQ)**: REQ를 등록하면(계정 없는 요청자는 PO·Manager가 대리 작성) REQ 문서 PR과 GitHub Issue가 함께 생성되고 서로 링크된다. 관리자가 수락하면 PR이 병합된다(`accepted`).
2. **분리**: 중간 관리자가 수락된 REQ를 FR/NFR 문서로 나눈다.
3. **승인**: 관리자가 FR/NFR을 승인하거나 반려·의견을 남긴다. 승인하면 PR이 병합되고 문서에 승인 기록이 남는다.
4. **분해·할당**: 중간 관리자가 승인된 FR로 Epic·Story·Task·OPS를 만들고 담당자를 지정한다.
5. **개발**: 개발자가 상태를 `in-progress → review → testing`으로 바꾼다.
6. **테스트**: QA가 FR/NFR에 연결된 TEST를 실행해 결과를 기록한다. 실패하면 BUG를 만든다. 통과하면 Task를 `done`으로 바꾼다.
7. **배포**: RELEASE 문서에 포함 범위와 Git 태그를 기록한다. 대시보드는 태그가 실제로 존재하는지 확인한다.

## 4. 문서 구조 (대상 저장소)

> 이 프로젝트(`project-management`) 자체의 문서 구조가 아니라, 앱이 관리하는 **대상 저장소**의 구조다.

```
docs/
├─ index.md                           # OKF 번들 메타데이터 (description, license, okf_version)
├─ members.md                         # 역할 파일
├─ requirements/
│   ├─ REQ-001-social-login.md        # 요구사항 (원본)
│   ├─ functional/
│   │   └─ FR-001-social-login.md
│   └─ non-functional/
│       └─ NFR-001-response-time.md
├─ development/
│   └─ epic/
│       └─ EPIC-001-auth/
│           ├─ epic.md
│           └─ story/
│               └─ STORY-001-kakao-login/
│                   ├─ story.md
│                   ├─ task/          # FE, BFF, BE, DB, Infra
│                   │   ├─ TASK-001-fe-login-button.md
│                   │   └─ TASK-002-be-oauth-api.md
│                   ├─ bug/
│                   │   └─ BUG-001-redirect-error.md
│                   └─ ops-task/      # 개발 외 필요한 작업
│                       └─ OPS-001-kakao-app-register.md
├─ test/                              # 테스트 (FR/NFR에 링크)
│   └─ TEST-001-kakao-login-success.md
└─ release/
    └─ RELEASE-2026-12-01.md
```

- **[결정]** 문서 형식은 **Google OKF v0.3**(Open Knowledge Format)을 따른다. 참고: https://cloud.google.com/blog/ko/products/data-analytics/introducing-okf-v0-3 , https://github.com/open-knowledge-format/open-knowledge-format
- **[결정]** 앱이 저장소를 새로 만들 때 위 골격(`index.md`, `members.md`, 빈 폴더)을 함께 생성한다.

### 4.1 문서 연결 규칙 (OKF 기반)

- **계층은 폴더 구조로만 표현한다.** Task의 상위 Story와 Epic은 경로에서 계산하며, front-matter에 중복해서 적지 않는다. (OKF: "링크는 상위/하위 관계가 아니며 디렉터리 트리만 계층을 정의한다")
- **front-matter의 링크는 참조 관계다.** 예: `requirements`, `tests`, `request`
- 링크 경로 규칙은 OKF를 따른다. `https:`로 시작하면 절대 URL, `/`로 시작하면 번들(`docs/`) 루트 기준, 그 외는 파일이 있는 디렉터리 기준이다.
- 문서 ID는 **파일명 접두어**(`TASK-002`)로 정한다. 저장소 안에서 유일해야 하고, 번호는 유형별로 하나씩 증가한다.
- `type`은 필수다. OKF 표준 필드 외에 이 앱이 정의하는 필드는 **`x-pm-` 접두어**를 쓴다(향후 OKF 버전과 충돌 방지).
- 앱이 문서를 수정할 때는 **자신이 모르는 키도 그대로 보존한다**(다른 도구나 에이전트가 추가한 메타데이터를 보호).
- 폐기·이동한 문서는 삭제하지 않고 `superseded_by`로 대체 문서를 가리킨다.
- 형식이 잘못된 문서나 끊어진 링크가 있어도 앱은 실패하지 않고 경고로 표시한다.

### 4.2 front-matter 예시

```yaml
---
type: task
title: OAuth 로그인 API 구현
x-pm-layer: backend            # frontend | bff | backend | db | infra
x-pm-status: in-progress       # todo | in-progress | review | testing | done
x-pm-assignee: hong            # 저장소 호스팅 서비스의 login (GitHub login 등)
x-pm-requirements: [/requirements/functional/FR-001-social-login.md, /requirements/non-functional/NFR-001-response-time.md]
x-pm-tests: [/test/TEST-001-kakao-login-success.md]
---

## 설명
...
```

```yaml
---
type: functional-requirement
title: 소셜 로그인
x-pm-status: approved          # draft | in-review | approved | changes-requested
x-pm-requirement: /requirements/REQ-001-social-login.md
x-pm-issue: https://github.com/OWNER/REPO/issues/12
x-pm-review:                   # 결과와 최종 의견만 기록 (댓글 전체는 Issue/PR에)
  result: approved             # approved | changes-requested
  by: kim
  at: 2026-12-17T10:00:00+09:00
  comment: 카카오·네이버 우선, 구글은 2차
verified:                      # OKF 검증 이벤트 = 관리자 승인 기록
  - by: human:kim
    at: 2026-12-17T10:00:00+09:00
---
```

- **[결정]** 승인 후 본문이 의미 있게 바뀌면 OKF 규칙에 따라 승인이 더 이상 최신이 아니게 되고, 화면에 "마지막 변경 전에 승인됨"으로 표시해 재승인을 요구한다.
- **[구현자]** 필드 이름(`verified`, `generated.at` 등)이 정확히 무엇인지는 OKF v0.3 사양에서 확인해 맞춘다.

### 4.3 문서 유형별 상태 **[결정]**

| 유형 | `type` | 상태 |
|---|---|---|
| REQ | `requirement` | `draft → accepted / rejected` (수락 후 FR/NFR로 분리) |
| FR / NFR | `functional-requirement` / `non-functional-requirement` | `draft → in-review → approved / changes-requested` |
| Epic / Story | `epic` / `story` | 하위 Task 상태에서 계산(저장하지 않음) |
| Task | `task` | `todo → in-progress → review → testing → done` |
| OPS | `ops-task` | `todo → in-progress → done` |
| BUG | `bug` | `open → in-progress → testing → closed` |
| TEST | `test` | `draft → ready → passed / failed`. 실행 이력은 본문 표에 남긴다 |
| RELEASE | `release` | `planned → released`. `x-pm-tag`에 Git 태그를 기록한다 |

## 5. 기능 범위 (Scope)

### 5.1 인증·접근

- **FR-A1** GitHub 로그인. **[결정]** 제품화를 고려해 OAuth App 대신 **GitHub App**으로 구현한다(저장소 단위 권한, 조직 설치 지원). **[사용자-수정]** 초기 개발 시 OAuth App으로 빠른 개발 및 피드백
- **FR-A2** 현재 사용자가 저장소에 접근할 수 있는지 확인한다. `GET /repos/{owner}/{repo}` 응답의 `permissions`를 쓴다(읽기 권한으로도 동작).
- **FR-A3** collaborators 목록을 조회하고 역할 파일과 대조해 보여준다. `GET /repos/{owner}/{repo}/collaborators`는 write 이상 권한이 있어야 호출할 수 있으므로, 쓰기 권한이 있는 사용자에게만 전체 목록을 보여준다.
- **FR-A4** 로그아웃, 세션 만료 처리

### 5.2 저장소

- **FR-R1** 사용자가 접근할 수 있는(App이 설치된) 저장소 목록을 보여주고 선택하게 한다.
- **FR-R2** 새 저장소를 만들고 `docs/` 골격을 초기화한다.
- **FR-R3** 기존 저장소에 `docs/` 골격이 없으면 초기화 PR을 제안한다.

### 5.3 문서 수집 (읽기)

- **[결정]** 데이터는 **매번 GitHub API로 읽는다**(앱 DB·캐시 서버 없음).
- **[결정]** **Git Trees API**(recursive)로 `docs/` 목록을 한 번에 받고, **GraphQL**로 본문을 묶어서 가져온다.
- **[결정]** 브랜치의 최신 커밋 SHA를 조건부 요청(ETag)으로 확인한다. 변경이 없으면 304 응답을 받으며, 이 응답은 rate limit에 포함되지 않는다.
- front-matter를 파싱해 문서 그래프(계층 + 링크)를 만든다.
- **[결정]** `pm:` 라벨이 붙은 열린 PR의 변경 문서도 같은 GraphQL 요청 안에서 읽어 "검토 중"으로 표시한다.

### 5.4 문서 쓰기

- **[결정]** 변경 종류에 따라 반영 방식을 다르게 한다.
  - **PR 생성**: REQ 추가·수정, FR/NFR 분리, 역할 파일 수정 **[제안: 역할 파일 포함]**
  - **[결정]** FR/NFR은 문서 하나마다 PR 하나를 만들어 개별로 승인·반려한다. 반려된 PR은 닫지 않고 수정을 기다린다. 앱이 만든 PR에는 `pm:` 라벨을 붙인다.
  - **기본 브랜치에 직접 커밋**: 상태 변경, 할당, Epic·Story·Task·OPS 생성 **[제안: 생성 포함]**, TEST 결과 기록, BUG 등록, RELEASE 작성
- **승인**: 관리자가 앱에서 승인하면 해당 PR에 승인 기록(`verified`)을 커밋하고 PR을 병합한다. 반려하면 PR에 리뷰 의견을 남기고 상태를 `changes-requested`로 바꾼다.
- **[결정]** 기본 브랜치가 보호되어 직접 커밋할 수 없으면 자동으로 PR을 만들어 반영하고, 대시보드에 "브랜치 보호로 PR 경유 중" 경고를 표시한다.
- **동시 수정 충돌**: 파일을 수정할 때 기준 blob SHA를 함께 보낸다. 그사이 다른 사람이 수정했다면 저장하지 않고 다시 불러오도록 안내한다.
- **커밋 주체** **[결정]**: 쓰기 권한이 있는 사용자는 사용자 토큰으로 커밋한다. 쓰기 권한이 없는 client·business-unit의 REQ 등록은 App 설치 토큰으로 PR을 만들고, 실제 요청자를 front-matter와 `Co-authored-by`에 기록한다.
  - **[결정]** 초기 OAuth App 단계에서는 설치 토큰이 없으므로, client·business-unit에게 저장소 write 권한을 주고 본인 토큰으로 PR을 만든다.
- 본문 편집은 마크다운 입력과 미리보기로 제공한다 **[결정]**.

### 5.5 요청·의견

- **[결정]** 요청과 의견은 **GitHub Issue와 `docs/` 문서 양쪽**에 남긴다. 문서는 제품화를 위해 필요하다.
- **[결정]** 댓글을 하나하나 `docs/`에 기록하지 않는다. `docs/`에는 승인·반려 같은 **결과와 최종 의견만** `x-pm-review`로 기록한다.
- **[결정]** 문서가 기준이고 Issue는 대화 공간이다. 문서의 `x-pm-issue`와 Issue 본문이 서로를 링크한다. Issue에는 `pm:request` 라벨을 붙인다.
- **[결정]** 검토 중(PR이 열려 있는) REQ·FR·NFR에 대한 의견은 PR 리뷰 댓글로, 그 외 의견은 연결된 Issue 댓글로 남긴다.

### 5.6 개발·테스트·배포

- **FR-D1** 중간 관리자: 승인된 FR을 골라 Epic·Story·Task·OPS를 만들고 담당자를 지정한다(담당자 후보 = 역할 파일 + collaborators).
- **FR-D2** 개발자: "내 할당 항목" 목록, 상태 변경
- **FR-T1** QA: FR/NFR에 연결된 TEST 작성, 실행 결과(통과·실패, 실행자, 일시, 메모) 기록
- **FR-T2** TEST가 실패하면 BUG를 만들고, TEST·관련 Story와 연결한다.
- **FR-T3** QA만 Task를 `done`으로, BUG를 `closed`로 바꿀 수 있다.
- **[결정]** 배포: `docs/release/RELEASE-*.md`가 배포 범위(FR·Task 목록)의 기준이고, `x-pm-tag`로 GitHub Release/태그를 연결한다. 대시보드는 그 태그가 실제로 존재하는지 함께 표시한다.
- **[결정]** 태그는 기본적으로 같은 저장소에서 확인한다. 코드가 다른 저장소에 있으면 RELEASE 문서의 `x-pm-repo`로 지정한다.

### 5.7 대시보드

```
[repo: benggri/shop ▾]                                       @hong (manager)
───────────────────────────────────────────────────────────────────────────────────
REQ 12 → FR 8 / NFR 4 → 승인 6 → Task 14 → 테스트 9/12 통과 → 배포 1
───────────────────────────────────────────────────────────────────────────────────
FR-001 소셜 로그인   ✅승인  EPIC-001 ▸ STORY-001  Task 2/3   TEST 4/5 ✅   🚀 RELEASE-2026-12-01 (v1.2.0 ✔)
FR-002 장바구니      ⏳검토  PR #12                 -          -             -
NFR-001 응답시간     ✅승인  TASK-002               1/1        TEST 0/1 ❌   -
```

- 요구사항별 추적표: REQ → 승인 → 분해 → 진행 → 테스트 → 배포
- **[결정]** 역할별 첫 화면: 개발자는 "내 할당", QA는 "테스트 대기", 관리자는 "승인 대기", client·business-unit은 "내 REQ 진행 상황"
- 문서 상세 화면: 본문, front-matter, 연결된 문서, 연결된 Issue/PR, 형식 경고

## 6. 비기능 요구사항

- **NFR-1 데이터 일관성**: 저장소 문서가 유일한 기준이다. 앱 밖에서 문서를 수정해도 다음 조회 때 그대로 반영된다.
- **NFR-2 API 한도**: 일반적인 화면 하나를 볼 때 GitHub API를 최대 3회 정도만 호출한다(변경이 없으면 304). **[구현자]** 문서 수백 개 규모에서 측정해 기준을 확정한다.
- **NFR-3 보안**: 토큰은 서버에서만 다루고 암호화된 httpOnly 쿠키 세션에 저장한다. 브라우저에 토큰을 노출하지 않는다. App에는 최소 권한만 요청한다(Contents·Issues·Pull requests·Metadata, 필요 시 Administration).
- **NFR-4 관용성**: 형식이 잘못된 문서나 끊어진 링크가 있어도 화면이 깨지지 않는다(OKF 소비자 규칙).
- **NFR-5 제품화 대비**: 저장소·조직이 여러 개여도 동작하고, 특정 저장소나 조직 이름을 코드에 하드코딩하지 않는다.
  - **[결정]** 처음에는 배포처마다 App을 하나씩 등록하는 **self-hosted** 형태로 시작한다. App 설정(ID, 비밀키)은 환경변수로 주입해, 나중에 하나의 공개 App을 쓰는 멀티테넌트로 전환할 수 있게 한다.
- **NFR-6 저장소 호스팅 서비스 독립성** **[결정]**: 제품화가 결정되면 GitHub 외 서비스(GitLab, Bitbucket, Gitea 등)도 지원할 수 있어야 한다. 지금은 GitHub만 구현하되, 다른 서비스를 **구현체 추가만으로** 붙일 수 있게 설계한다.
  - **[제안]** 앱 코드는 서비스 중립 인터페이스(`lib/vcs`)만 사용하고, GitHub 구현은 `lib/vcs/github` 한 곳에 둔다. 화면·도메인 코드에서 GitHub SDK나 GitHub 전용 타입을 직접 import하지 않는다(ESLint로 강제).
  - **[제안]** 인터페이스는 이 앱이 쓰는 개념 단위로 정의한다.

    | 중립 개념 | GitHub | GitLab (참고) |
    |---|---|---|
    | 로그인 / 사용자 토큰 | OAuth App · GitHub App UAT | OAuth application |
    | 대리 작성용 서비스 토큰 | GitHub App 설치 토큰 | Project/Group access token |
    | 저장소 목록·생성 | repos, installations | projects |
    | 멤버·내 권한 | collaborators, `permissions` | project members, access level |
    | 문서 일괄 읽기 | Git Trees + GraphQL | repository tree + GraphQL |
    | 파일 커밋, 브랜치 | contents, git refs | commits API, branches |
    | 변경 요청 (승인 단위) | Pull Request | Merge Request |
    | 대화 | Issue, 댓글, 라벨 | Issue, note, label |
    | 배포 태그 | tags / Releases | tags / Releases |

  - **[제안]** 권한은 서비스별 등급(GitHub `read/write/maintain/admin`, GitLab `Reporter/Developer/Maintainer/Owner` 등)을 중립 등급 `read | write | admin`으로 바꿔서 판단한다.
  - **[제안]** `docs/` 문서 형식은 서비스 중립으로 유지한다. 외부 링크는 URL 전체(`x-pm-issue: https://...`)로 적고, "PR 번호"처럼 특정 서비스 용어를 필드 이름에 쓰지 않는다(`x-pm-change-request`). 사용자 식별자는 저장소가 있는 서비스의 login을 그대로 쓴다(문서는 한 서비스의 한 저장소에 있으므로 접두어가 필요 없다).
  - **[제안]** 서비스 종류와 주소(예: 자체 설치 GitLab URL)는 환경변수로 주입한다.

## 7. 기술 스택

- Next.js 최신 버전 (App Router). 저장소 호스팅 서비스(GitHub 등) API 호출은 서버(Route Handler / Server Action)에서만 한다.
- UI 라이브러리 shadcn
- **Facade Layer**: shadcn 컴포넌트는 `components/shared/ui`에서 re-export한다. `app`, `components`에서는 이 Facade만 import하고, shadcn 컴포넌트를 직접 import하는 것은 절대 금지한다.
  - **[결정]** ESLint `no-restricted-imports`로 직접 import를 막는다.
  - **[결정]** GitHub API 접근도 같은 원칙으로 감싸서, 화면 코드가 API 세부사항에 의존하지 않게 한다. **[제안]** NFR-6에 따라 위치는 `lib/vcs`(중립 인터페이스) + `lib/vcs/github`(구현)로 한다.
- **[구현자]** 인증 라이브러리, front-matter 파서, 마크다운 렌더러는 위 원칙 안에서 고른다.

## 8. 범위 외 (Out of Scope)

- 앱 전용 DB, 별도 Backend 애플리케이션 (Next.js 서버 런타임은 포함)
- 캐시 서버 (Redis 등)
- CI/CD 실행, 실제 배포 수행 (태그 존재 여부만 확인)
- GitHub 외 저장소 서비스(GitLab, Bitbucket 등)의 **구현** — 단, 나중에 붙일 수 있게 설계한다(NFR-6)
- 실시간 동시 편집

## 9. 검토한 접근 방식

| 결정 사항 | 검토한 안 | 선택 | 이유 |
|---|---|---|---|
| 역할의 출처 | A. 저장소 내 역할 파일 / B. GitHub 권한 등급에 연결 | **A** + collaborators 대조 | 프로젝트별로 역할을 자유롭게 지정하고 변경 이력을 남기기 위해. B로는 PM·PL처럼 같은 권한 등급 안의 역할을 구분할 수 없다 |
| 요청·의견 저장 | A. GitHub Issue / B. `docs/` 문서 | **A + B** | Issue는 읽기 권한만으로 대화할 수 있고, 문서는 제품화에 필요한 기록이다. 문서에는 결과와 최종 의견만 남긴다 |
| 쓰기 반영 | A. 직접 커밋 / B. 항상 PR / C. 변경 종류별 | **C** | 승인을 PR 병합에 연결하면서도, 상태 변경은 지연 없이 반영한다 |
| 배포 판단 | A. RELEASE 문서 / B. GitHub Releases API / C. 문서 + 태그 확인 | **C** | 문서를 기준으로 하면서 실제 배포와 어긋나는 것을 막는다 |
| 테스트 | A. 상태값만 / B. TEST 문서 / C. B + QA 역할 | **B + C** | 요구사항부터 테스트·배포까지 하나로 추적하고, 완료 판정을 분리한다 |
| 문서 수집 | A. 파일별 Contents API / B. Trees + GraphQL / C. tarball | **B** | DB 없이 "매번 읽기"를 지키면서 API 한도를 거의 쓰지 않는다 |
| 호스팅 서비스 | GitHub 전용 / 중립 인터페이스 + GitHub 구현 | **중립 인터페이스 + GitHub 구현** [결정·제안] | 제품화 시 GitHub 외 서비스 지원 가능성. 지금 비용은 인터페이스 한 겹뿐이다 |
| 인증 방식 | OAuth App / GitHub App | 초기 **OAuth App** → 제품화 시 **GitHub App** [결정] | 초기에는 빠른 개발·피드백. 이후 저장소 단위 최소 권한, 조직 설치, client·business-unit 대신 커밋할 설치 토큰 |

## 10. 구현자에게 남긴 사항

- OKF v0.3 표준 필드 이름 확인과 `x-pm-*` 필드 최종 확정
- `members.md`의 정확한 형식 (front-matter 목록 또는 표)
- 문서 ID 채번 방식 (동시 생성 시 번호 충돌 처리)
- 라이브러리 선정 (7장 원칙 안에서)
- 화면 상세 디자인 (shadcn 기반)
- `lib/vcs` 인터페이스의 세부 메서드 시그니처 (NFR-6 표의 개념 범위 안에서)
