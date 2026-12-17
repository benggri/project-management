# Plan 2 인계 문서 — 쓰기 기능

> 다른 세션에서 Plan 2(쓰기 기능)를 바로 시작할 수 있도록 현재 상태, 범위, 규칙, 열린 질문을 정리한다.
> 작성: 2026-12-17. 기준 커밋: `069f8e6` (main, dev 포트 3001로 변경 포함).

## 0. 새 세션에서 이렇게 시작한다

새 세션 첫 메시지 예시:

```
/superpowers:brainstorming @benggri/project-management/docs/requirements/2026-12-17/04/hand-off-plan2.md
이 인계 문서대로 Plan 2(쓰기 기능)를 시작해주세요.
```

진행 순서 (지금까지와 같다):

1. **brainstorming**: 이 문서와 아래 "먼저 읽을 문서"를 읽는다. §5의 열린 질문을 사용자와 정리한다.
2. **요구사항 문서**: `docs/requirements/2026-12-17/04/` 폴더에 작성한다. 예: `WRITE.md`. 이 폴더가 Plan 2 요구사항 폴더다. builder-check subagent 검토 → 사용자 승인 → 커밋.
3. **writing-plans**: `docs/superpowers/plans/2026-12-17-<topic>.md`에 작성한다. 범위가 크면 2a·2b로 나눈다(§4.3 제안).
4. **실행**: 사용자가 이미 **Subagent-driven** 방식을 선택했다.
   - implementer와 reviewer는 sonnet급 모델을 쓴다.
   - 최종 전체 리뷰는 opus급 모델로 한다.
5. **마무리**: Playwright E2E와 스크린샷을 갱신하고, 사용자에게 한국어로 짧게 보고한다.

## 1. 먼저 읽을 문서

| 문서 | 왜 |
|---|---|
| `docs/requirements/2026-12-17/01/INIT.md` | 전체 요구사항. Plan 2는 **§2.1 권한, §3 흐름, §4 문서 구조·상태, §5.2 저장소, §5.4 문서 쓰기, §5.5 요청·의견**에 해당한다 |
| `docs/superpowers/plans/2026-12-17-foundation-readonly-dashboard.md` | Plan 1 계획. 상단에 전체 로드맵(Plan 1~4)과 Global Constraints가 있다 |
| `docs/requirements/2026-12-17/02/UI.md` | UI 규칙(토큰, 상태 표시, 접근성, 한국어 문구) |
| `docs/requirements/2026-12-17/03/CHARTS-GRID.md` | 차트·그리드. §5 D1(셀 편집 연기)이 Plan 3와 연결된다 |
| `docs/guideline/github-app/` | OAuth App, GitHub App 만드는 방법, 환경별 설정(`03-environment.md`에 Local OAuth App 정보) |
| `application/project-management/AGENTS.md` | "이 Next.js는 학습 데이터와 다르다". 코드를 쓰기 전에 `node_modules/next/dist/docs/`를 확인한다 |

## 2. 현재 상태 (Plan 1 + UI + 차트·그리드 완료)

- **앱 위치**: `application/project-management` (`npm run dev` → :3001). **worktree를 쓰지 않고** 여기서 직접 작업한다(사용자 지시).
- **기능은 모두 읽기 전용이다.** 현재 있는 기능:
  - GitHub OAuth 로그인, 로그아웃, 세션 만료 처리
  - 저장소 목록·검색, 권한 확인(`permissions`)
  - collaborators와 `docs/members.md` 대조
  - 문서 수집: Git Trees + GraphQL을 100개 단위로 묶어 읽기
  - OKF 파싱, 문서 그래프 구성, 경고 표시
  - 대시보드
    - 파이프라인 카드, 주의 카드, 섹션 내비
    - 차트 5개: 요구사항·Task·테스트 도넛, 레이어별 막대, 30일 `docs/` 커밋 추이
    - 추적표·작업 목록: TanStack Table v9 `/legacy` + Virtual + dnd-kit 열 순서 변경
    - 경고, 멤버
- **테스트**: vitest 146개, lint, build, Playwright E2E 25개가 모두 통과한다. 스크린샷 01~23은 `docs/e2e-test/`에 있다.
- **주요 코드 위치**:
  - `src/lib/vcs/types.ts`: 서비스 중립 `VcsClient`. 지금은 읽기 메서드만 있다: `getViewer`, `listRepositories`, `getRepository`, `listMembers`, `readDocs`, `tagExists`, `listCommitDates`. **Plan 2에서 쓰기 메서드를 여기에 추가한다.**
  - `src/lib/vcs/github/`: GitHub 구현. `client.ts`, `http.ts`(fetch·페이지네이션·ETag), `docs.ts`, `oauth.ts`, `permission.ts`. 이 폴더는 `lib/vcs` 밖에서 import할 수 없다(ESLint로 강제).
  - `src/lib/pm/`: I/O 없는 순수 도메인 함수. `okf.ts`, `graph.ts`, `members.ts`, `view.ts`, `work.ts`, `charts.ts`, `activity.ts`, `compare.ts`, `load-dashboard.ts`.
  - `src/lib/with-vcs.ts`: `VcsAuthError`가 나면 `/api/auth/session-expired`로 리다이렉트한다.
  - `src/lib/session.ts`: iron-session 쿠키 `pm_session`. `SessionData`에 `tokens`, `login`, `oauthState`가 들어 있다.
  - `src/components/shared/ui`: shadcn Facade. 화면 코드는 여기서만 import한다.
  - `src/components/shared/data-grid/`: 공통 그리드. Plan 3에서 편집 셀을 이 위에 붙인다.
  - `e2e/mock-github/server.ts`, `fixtures.ts`: GitHub API mock(:4010). **지금은 읽기 엔드포인트만 있다.** Plan 2에서 쓰기 엔드포인트를 추가해야 한다.
- **members.md 형식**(Plan 1에서 확정): front-matter `type: members`, `x-pm-members: [{ login, roles: [...], layers?: [...] }]`.
- **OAuth scope**: `repo read:org read:user`. 이미 쓰기가 가능한 scope다.

## 3. 반드시 지킬 규칙

- **Git**
  - 작성자는 `benggri <benggri@gmail.com>`(설정되어 있음).
  - **`Co-authored-by` 트레일러를 넣지 않는다.**
  - 경로를 명시해서 stage한다.
  - push는 사용자에게 묻고 한다.
- **비밀 정보**
  - `application/project-management/.env.local`은 실제 OAuth 비밀값이다. **읽거나 커밋하지 않는다.**
  - `application/project-management/AGENTS.md`는 `next dev`가 생성한 파일로, 아직 커밋하지 않았다. 커밋할지는 사용자에게 확인한다.
- **아키텍처**
  - 호스팅 서비스 API는 서버에서만 호출한다.
  - 화면·도메인 코드는 `@/lib/vcs`만 쓴다(NFR-6: 나중에 GitLab 등을 구현체 추가만으로 붙인다).
  - 쓰기 개념도 중립 이름으로 정의한다. 예: `ChangeRequest`(PR/MR), `Conversation`(Issue). 필드 이름은 `x-pm-change-request`처럼 쓰고, "PR 번호" 같은 서비스 용어를 쓰지 않는다(INIT NFR-6).
- **데이터**
  - 앱 DB·캐시 없이 매번 GitHub API로 읽는다.
  - 토큰은 서버 쿠키 세션에만 둔다.
- **OKF**
  - `type`은 필수다. 앱 필드는 `x-pm-` 접두어를 붙인다.
  - 계층은 폴더로만 표현한다.
  - **수정할 때 모르는 키도 보존한다.**
  - 문서를 삭제하지 않고 `superseded_by`를 쓴다.
- **Next 16**
  - `cacheComponents: true`라서 동적 데이터는 `<Suspense>` 안에 둔다.
  - Route Handler는 `connection()`을 호출한다.
  - Server Action을 쓰면 문서(`node_modules/next/dist/docs/`)로 현재 API를 확인한다.
- **UI**
  - shadcn base-nova(`@base-ui/react`)를 쓴다. 링크 버튼은 `asChild`가 아니라 `render` + `nativeButton={false}`로 만든다.
  - 문구는 한국어로 쓴다.
  - 색은 상태 토큰을 쓴다: `--success`, `--warning`, `--danger`, `--info`, `-strong`.
- **E2E**
  - `npm run test:e2e`를 실행하면 mock(:4010)이 뜨고, 앱(:3100)을 빌드한 뒤 실행한다.
  - 테스트는 `e2e/helpers.ts`의 `test`(콘솔 오류·하이드레이션 가드)를 쓴다.
  - 스크린샷은 `shot()`으로 저장소 루트 `docs/e2e-test/`에 찍는다. 한글 폰트는 설치되어 있다.
  - 커밋할 때는 바뀐 스크린샷만 포함한다.

## 4. Plan 2 범위

### 4.1 로드맵상의 Plan 2 (Plan 1 계획서 기준)

> 쓰기: REQ 등록(PR+Issue), FR/NFR 분리 PR, 승인·반려(`x-pm-review`, `verified`), 직접 커밋, 브랜치 보호 시 PR 우회, 충돌 처리, 열린 `pm:` PR 읽기, 저장소 생성·골격 초기화

### 4.2 INIT.md에서 이미 정해진 것 (다시 묻지 않는다)

- **반영 방식** (§5.4)
  - **PR**: REQ 추가·수정, FR/NFR 분리, 역할 파일 수정. FR/NFR은 문서 1개당 PR 1개를 만든다. 반려된 PR은 닫지 않는다. 앱이 만든 PR에는 `pm:` 라벨을 붙인다.
  - **직접 커밋**: 상태 변경, 할당, 생성, TEST 결과, BUG, RELEASE. 이것들은 대부분 Plan 3 범위다.
- **REQ 등록** (§3-1, §5.5)
  - REQ 문서 PR과 GitHub Issue(`pm:request` 라벨)를 함께 만들고 서로 링크한다(`x-pm-issue`).
  - 관리자가 수락하면 PR을 병합하고 상태가 `accepted`가 된다.
- **대리 작성**: 계정 없는 요청자의 REQ는 owner·manager가 작성하고 `x-pm-requested-by`에 실제 요청자를 적는다.
- **승인** (§5.4): 앱에서 승인하면 PR에 `x-pm-review`와 `verified`를 커밋한 뒤 병합한다. 반려하면 PR 리뷰 의견을 남기고 `changes-requested`로 바꾼다.
- **의견** (§5.5)
  - 댓글은 `docs/`에 기록하지 않는다. 결과와 최종 의견만 `x-pm-review`에 남긴다.
  - 검토 중인 문서는 PR 리뷰 댓글로, 그 외에는 Issue 댓글로 의견을 남긴다.
- **승인 이후 변경** (§4.2): 승인 후 본문이 바뀌면 "마지막 변경 전에 승인됨"으로 표시하고 재승인을 받는다.
- **브랜치 보호**: 직접 커밋이 불가능하면 자동으로 PR을 만들고 경고를 표시한다.
- **충돌 처리**: 기준 blob SHA를 함께 보낸다. 그사이 바뀌었으면 저장하지 않고 다시 불러오라고 안내한다.
- **커밋 주체**: 사용자 토큰으로 커밋한다. OAuth App 단계에서는 client·business-unit에게도 write 권한을 주고 본인 토큰으로 PR을 만든다. 설치 토큰 대리 커밋은 Plan 4에서 한다.
- **권한** (§2.1 매트릭스)
  - 앱은 GitHub 권한을 넘어서지 않는다.
  - 역할은 있지만 GitHub 권한이 부족하면 해당 기능을 비활성화하고 이유를 표시한다.
- **본문 편집**: 마크다운 입력 + 미리보기.
- **저장소** (§5.2): 새 저장소를 만들고 §4 골격(`index.md`, `members.md`, 빈 폴더)을 함께 생성한다. 기존 저장소에 골격이 없으면 초기화 PR을 제안한다.
- **열린 PR 읽기** (§5.3): `pm:` 라벨이 붙은 열린 PR의 변경 문서도 같은 GraphQL 요청으로 읽어 "검토 중"으로 표시한다.

### 4.3 제안 (brainstorming에서 확인)

- **분할 제안**: 범위가 커서 계획을 둘로 나누는 것을 제안한다.
  - **2a**: 쓰기 기반(`VcsClient` 쓰기 메서드, 충돌·브랜치 보호 처리, mock 쓰기 엔드포인트), REQ 등록, FR/NFR 분리, 승인·반려, 열린 `pm:` PR 표시
  - **2b**: 저장소 생성, 골격 초기화 PR, 역할 파일 수정 PR
- **화면 구조**: UI.md 결정 B(한 페이지 + 섹션 내비)는 대시보드 하나만 있던 시절 기준이다. 작성·상세 화면이 생기므로 사이드바와 여러 페이지 구조로 확장할지 결정해야 한다(UI.md §5에서 "Plan 3에서 사이드바"로 예고).
- **새 문서 경로**: 앱이 새 문서를 만들 때는 INIT §4 구조를 따른다: `docs/requirements/REQ-*.md`, `requirements/functional/FR-*.md`, `requirements/non-functional/NFR-*.md`. 현재 mock fixture는 `docs/requirements/FR-001-login.md`, `docs/epics/...`처럼 다른 경로를 쓴다. 읽기는 경로와 무관하게 `type`으로 동작하지만, 쓰기 테스트용 fixture는 §4 구조로 맞추는 것이 좋다.

## 5. 열린 질문 (사용자와 정해야 할 것, 중요한 순서)

1. **문서 ID 채번과 동시 생성 충돌** (INIT §10): 두 사람이 동시에 REQ를 만들면 번호가 겹칠 수 있다.
   - 안 A: 다음 번호를 계산해 쓰고, 생성 시 경로 충돌이 나면 재시도한다.
   - 안 B: PR 병합 시점에 번호를 확정한다.
2. **승인 = PR 병합**: 저장소에 "리뷰 필수" 같은 브랜치 보호가 있으면 앱의 병합이 막힌다. 이때 어떻게 할지 정해야 한다.
   - 안내만 하고 GitHub에서 병합하게 할지
   - 앱이 GitHub 리뷰 승인도 함께 남길지(작성자 본인은 승인할 수 없다는 제약이 있다)
3. **REQ 수락과 FR/NFR 분리의 순서·단위**: 분리할 때 FR/NFR 여러 개를 PR 여러 개로 한 번에 만드는지, 원본 REQ에 분리 결과 링크를 남기는지 정해야 한다.
4. **저장소 생성**: 개인·조직 중 어디에 만들지, 기본 공개 범위(private 권장), 템플릿 사용 여부, 생성 직후 members.md에 생성자를 owner로 넣을지.
5. **쓰기 진입점**: Server Action과 Route Handler 중 무엇을 쓸지. CSRF 방어(Server Action 기본 Origin 검사)와 낙관적 UI 여부도 정한다. 이건 구현자 결정이어도 된다.
6. **마크다운 편집기와 미리보기 라이브러리**: 렌더러 sanitize(XSS)가 필수다. 이건 구현자 결정이어도 된다.
7. ~~사용자 확인 대기 (Plan 3 관련)~~ **답변 받음(2026-12-17)**: CHARTS-GRID D1은 **칸반식 행 드래그**(카드를 상태 열 사이로 옮겨 상태 변경 커밋)를 원한다. 드래그는 화면의 상태만 바꾸고(변경 대기 표시), **저장 버튼을 눌러야 커밋된다** — 여러 카드를 옮긴 뒤 한 번에 저장하며, 저장 전에는 취소할 수 있다 **[사용자-수정 2026-12-17]**. Plan 3에서 만든다.

## 6. 알아 둘 환경·기술 메모

- **GitHub 쓰기 API 후보**:
  - contents `PUT`(blob `sha`로 충돌 감지), git refs(브랜치 생성)
  - pulls(생성, merge), issues(생성, 댓글, 라벨), pull reviews
  - `POST /user/repos`, `/orgs/{org}/repos`
  - 브랜치 보호 조회
  - 여러 파일을 한 커밋에 넣으려면 Git Data API(trees, commits)나 GraphQL `createCommitOnBranch`를 쓴다.
- **mock 서버**
  - 쓰기 엔드포인트와 상태(메모리)를 추가해야 한다. `mockControl("reset")`으로 초기화하는 패턴이 있다.
  - keep-alive 경합을 막으려고 `keepAliveTimeout`을 65초로 설정해 두었다.
- **TanStack Table v9**: `/legacy` 어댑터를 쓴다. 열 옵션은 `sortFn`, `sortUndefined: "last"`, `sortDescFirst: false`이고, 정렬 상태 유지는 DataGrid가 처리한다.
- **Recharts**: `accessibilityLayer={false}`와 `isAnimationActive={false}`를 유지한다.
- **스크린샷 시각 표기**: Playwright 브라우저 로케일이 영어라 시각이 "PM" 형식으로 나온다. 바꾸려면 config에 `locale: "ko-KR"`를 넣는다(사용자 미확인).
- **보류된 사소한 항목**:
  - 커밋 조회 404/409 단위 테스트
  - activity Suspense 안의 세션 만료 E2E
  - 알 수 없는 작업 상태용 필터 옵션

## 7. 이후 계획 (참고)

| Plan | 범위 |
|---|---|
| 3 | Epic/Story/Task/OPS 생성·할당, 상태 전이 권한, TEST/BUG, RELEASE 작성, 역할별 첫 화면, 문서 상세 화면, 칸반식 행 드래그(D1, 사용자 확인) |
| 4 | GitHub App 전환: UAT+refresh, 설치 토큰 대리 커밋, installations 기반 저장소 목록 |
